// 跟读打分的核心：一个小的英语识别模型（Zipformer，按声音一小段一小段地认），已知该读哪句，
// 把这句话的每个词贴到录音里最像的位置上，看模型在那里有多大把握是它；再自由听写一遍互相印证。
// 网页的 worker 和 tools/asr-test.mjs 共用。
import { fbank } from './fbank.js';
export const NUM = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');

export function words(text) {
  // 课文原句 -> [{show:'Hello!', key:'hello'}]，show 用来显示，key 用来比对
  return text.split(/\s+/).filter(Boolean).map(show => {
    let key = show.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9']/g, '');
    if (/^\d+$/.test(key) && +key < NUM.length) key = NUM[+key];
    if (key === 'ok') key = 'okay';
    return { show, key };
  }).filter(w => w.key);
}
// 同一个词模型可能写成别的样子，读哪种都算
const ALSO = { colour: ['color'], mr: ['mister'], okay: ['o k'], er: ['uh', 'ah'], meow: ['miaow'], ha: ['hah'],
  one: ['won'], two: ['too', 'to'], to: ['two', 'too'], too: ['two', 'to'], four: ['for'], eight: ['ate'], red: ['read'], blue: ['blew'], new: ['knew'], hi: ['high'],
  here: ['hear'], "here's": ['here is'], "it's": ['it is'], "i'm": ['i am'], "what's": ['what is'], "don't": ['do not'], "can't": ['can not'], see: ['sea'], no: ['know'], plane: ['plain'], row: ['roe'], tail: ['tale'], be: ['bee'] };
export const spellings = w => [/-/.test(w.show) ? w.show.toLowerCase().replace(/-/g, ' ').replace(/[^a-z' ]/g, '') : w.key, ...(ALSO[w.key] || [])];

// 录音声音大小差很远（离得远、说话轻）：先调到差不多响。没有起伏的（没人说话，只有底噪、嗡嗡声）返回 null
export function level(a) {
  const n = 400, rms = [];
  for (let i = 0; i + n <= a.length; i += n / 2) { let s = 0; for (let j = i; j < i + n; j++) s += a[j] * a[j]; rms.push(Math.sqrt(s / n)); }
  rms.sort((x, y) => x - y);
  const hi = rms[Math.floor(rms.length * 0.95)] || 0, lo = rms[Math.floor(rms.length * 0.1)] || 0;
  if (hi < 1e-4 || hi < lo * 1.5) return null;
  const g = Math.min(300, 0.1 / hi);
  return a.map(x => Math.max(-1, Math.min(1, x * g)));
}

// 一个词切成词片：总分最高的那种切法（和模型训练时一样）。切不出来返回 []
export function splitter(pieces) {
  const id = new Map(pieces.map((p, i) => [p[0], i]));
  return word => {
    const w = '▁' + word.toUpperCase(), best = [{ s: 0 }];
    for (let e = 1; e <= w.length; e++) for (let b = 0; b < e; b++) {
      const k = id.get(w.slice(b, e));
      if (k == null || !best[b]) continue;
      const s = best[b].s + pieces[k][1];
      if (!best[e] || s > best[e].s) best[e] = { s, b, k };
    }
    const out = [];
    for (let e = w.length; e > 0 && best[e]; e = best[e].b) out.unshift(best[e].k);
    return out;
  };
}

const GAP = 14;
const FRAME = 0.04, V = 500, PAD = 0.2;  // 模型每 40 毫秒给一格；500 个词片；结尾补 0.2 秒空白，最后一个音才认得全
// pieces：词片表 [[词片, 分], …]，编号就是顺序（data/pieces.json，从模型的 bpe.model 导出）
export async function makeScorer(ort, { encoder, decoder, joiner }, pieces, opts = {}) {
  const piece = pieces.map(p => p[0]);
  // 一个一个建：三个一起建，后两个会抢着占内存
  const open = m => ort.InferenceSession.create(m, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', ...opts });
  const E = await open(encoder), D = await open(decoder), J = await open(joiner);

  const encode = splitter(pieces);
  const cache = new Map();
  async function decode(pairs) {
    const need = pairs.filter(p => !cache.has(p[0] * V + p[1]));
    if (need.length) {
      const out = (await D.run({ y: new ort.Tensor('int64', BigInt64Array.from(need.flat().map(BigInt)), [need.length, 2]) })).decoder_out;
      need.forEach((p, i) => cache.set(p[0] * V + p[1], out.data.slice(i * 512, i * 512 + 512)));
    }
    return pairs.map(p => cache.get(p[0] * V + p[1]));
  }
  async function join(enc, dec, n) { return (await J.run({ encoder_out: new ort.Tensor('float32', enc, [n, 512]), decoder_out: new ort.Tensor('float32', dec, [n, 512]) })).logit.data; }
  // 一行 500 个打分变成对数概率
  function norm(d, o) {
    let mx = -Infinity; for (let i = 0; i < V; i++) if (d[o + i] > mx) mx = d[o + i];
    let s = 0; for (let i = 0; i < V; i++) s += Math.exp(d[o + i] - mx);
    return mx + Math.log(s);
  }

  // 听：整段录音变成一格一格的声音特征
  async function hear(a) {
    const x = new Float32Array(a.length + PAD * 16000);
    x.set(a);
    const { data, frames } = fbank(x);
    const r = await E.run({ x: new ort.Tensor('float32', data, [1, frames, 80]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]) });
    return { data: r.encoder_out.data, T: r.encoder_out.dims[1] };
  }
  // 自由听写
  async function dictate({ data, T }) {
    let h = [0, 0], out = [], last = -1, total = 0;
    for (let t = 0; t < T; t++) {
      const [d] = await decode([h]);
      const l = await join(data.slice(t * 512, t * 512 + 512), d, 1);
      let y = 0; for (let i = 1; i < V; i++) if (l[i] > l[y]) y = i;
      total += l[y] - norm(l, 0);
      if (y > 2) { out.push(piece[y]); h = [h[1], y]; last = t; }
    }
    return { heard: out.join('').replace(/▁/g, ' ').trim(), last, total };
  }
  // 贴：这串词片和录音怎么对上最像；返回每个词片的把握和时间
  async function align({ data, T }, ids) {
    const U = ids.length, W = U + 1, hist = [0, 0, ...ids];
    const ds = await decode(Array.from({ length: W }, (_, u) => [hist[u], hist[u + 1]]));
    const stay = new Float32Array(T * W), go = new Float32Array(T * W);
    const n = 24;  // 一次算 24 格，内存不猛涨
    for (let t0 = 0; t0 < T; t0 += n) {
      const k = Math.min(n, T - t0), e = new Float32Array(k * W * 512), d = new Float32Array(k * W * 512);
      for (let t = 0; t < k; t++) for (let u = 0; u < W; u++) {
        e.set(data.subarray((t0 + t) * 512, (t0 + t + 1) * 512), (t * W + u) * 512); d.set(ds[u], (t * W + u) * 512);
      }
      const l = await join(e, d, k * W);
      for (let t = 0; t < k; t++) for (let u = 0; u < W; u++) {
        const o = (t * W + u) * V, z = norm(l, o), q = (t0 + t) * W + u;
        stay[q] = l[o] - z; if (u < U) go[q] = l[o + ids[u]] - z;
      }
    }
    let dp = new Float64Array(W).fill(-1e9); dp[0] = 0;
    const back = new Uint8Array(T * W);
    for (let t = 0; t < T; t++) {
      const nx = new Float64Array(W);
      for (let u = 0; u < W; u++) {
        const s = dp[u] + stay[t * W + u], m = u ? dp[u - 1] + go[t * W + u - 1] : -1e9;
        back[t * W + u] = m > s ? 1 : 0; nx[u] = Math.max(s, m);
      }
      dp = nx;
    }
    const at = new Array(U);
    for (let t = T - 1, u = U; t >= 0 && u > 0; t--) if (back[t * W + u]) at[--u] = t;
    // 录音太短、没走到的词片：没有读
    const lp = ids.map((_, k) => {
      let b = -50; if (at[k] == null || dp[U] < -1e8) return b;
      for (let t = Math.max(0, at[k] - 3); t <= Math.min(T - 1, at[k] + 3); t++) b = Math.max(b, go[t * W + k]);
      return b;
    });
    return { total: dp[U], lp, at };
  }

  // 单个词没有上下文，光看把握容易冤枉孩子：在这些词里比一比，录音最像哪个。返回 target 占几成、它贴上去差多少
  async function among({ data, T }, target, rivals) {
    const list = [...new Set([target, ...rivals])].map(w => [0, 0, ...w.split(' ').flatMap(encode)]);
    const ctx = new Map();  // 词片前两个 -> 这种前文下每一格要看的
    for (const h of list) for (let u = 0; u + 1 < h.length; u++) {
      const k = h[u] * V + h[u + 1]; if (!ctx.has(k)) ctx.set(k, { pair: [h[u], h[u + 1]], want: new Set([0]) });
      if (u + 2 < h.length) ctx.get(k).want.add(h[u + 2]);
    }
    const cs = [...ctx.values()], ds = await decode(cs.map(c => c.pair));
    cs.forEach(c => { c.lp = new Map([...c.want].map(y => [y, new Float32Array(T)])); });
    const n = Math.max(1, Math.floor(512 / T));
    for (let i = 0; i < cs.length; i += n) {
      const part = cs.slice(i, i + n), e = new Float32Array(part.length * T * 512), d = new Float32Array(part.length * T * 512);
      part.forEach((_, j) => { e.set(data.subarray(0, T * 512), j * T * 512); for (let t = 0; t < T; t++) d.set(ds[i + j], (j * T + t) * 512); });
      const l = await join(e, d, part.length * T);
      part.forEach((c, j) => { for (let t = 0; t < T; t++) { const o = (j * T + t) * V, z = norm(l, o); c.lp.forEach((a, y) => { a[t] = l[o + y] - z; }); } });
    }
    const tot = list.map(h => {
      const W = h.length - 1, at = h.slice(0, -1).map((x, u) => ctx.get(x * V + h[u + 1]).lp);
      let dp = new Float64Array(W).fill(-1e9); dp[0] = 0;
      for (let t = 0; t < T; t++) { const nx = new Float64Array(W); for (let u = 0; u < W; u++) nx[u] = Math.max(dp[u] + at[u].get(0)[t], u ? dp[u - 1] + at[u - 1].get(h[u + 1])[t] : -1e9); dp = nx; }
      return dp[W - 1];
    });
    const mx = Math.max(...tot);
    return { share: Math.exp(tot[0] - mx) / tot.reduce((a, x) => a + Math.exp(x - mx), 0), total: tot[0] };
  }

  // audio: 16kHz 单声道 Float32Array；target: 课文原句
  async function score(audio, target, names = [], vocab = [], rivals = []) {
    const ws = words(target), a0 = level(audio);
    if (!a0) return { ...grade(ws.map(w => ({ ...w, lp: -50 })), ''), rest: 0, silent: true };
    const enc = await hear(a0);
    const { heard, last, total: free } = await dictate(enc);
    // 有别的写法的词，挑贴得最好的那种
    const pick = ws.map(w => spellings(w)[0]);
    const run = async () => {
      const ids = [], own = [];
      pick.forEach((s, i) => s.split(' ').forEach(x => encode(x).forEach(k => { ids.push(k); own.push(i); })));
      return { ...await align(enc, ids), own };
    };
    let a = await run();
    const lpOf = i => { const x = a.lp.filter((_, k) => a.own[k] === i); return x.length ? (x.reduce((p, q) => p + q, 0) / x.length + Math.min(...x)) / 2 : -50; };
    for (let i = 0; i < ws.length; i++) for (const s of lpOf(i) < -1 ? spellings(ws[i]).slice(1) : []) {
      const old = pick[i]; pick[i] = s;
      const b = await run();
      if (b.total > a.total) a = b; else pick[i] = old;
    }
    const lps = ws.map((_, i) => lpOf(i));
    const me = ws.length === 1 && rivals.includes(spellings(ws[0])[0]) && lps[0] < -1 ? await among(enc, spellings(ws[0])[0], rivals) : null;
    const r = grade(ws.map((w, i) => ({ ...w, lp: lps[i], also: spellings(w).slice(1), share: me && me.total - free > -GAP ? me.share : 0 })), heard, names, vocab);
    // 没读完的句子，没读的词会被硬贴到结尾，所以只看听写听到哪
    const end = r.words.every(w => w.level === 'good') ? Math.max(last, a.at[a.at.length - 1] ?? 0) : last < 0 ? enc.T - 1 : last;
    // rest：最后一个词之后又过了多久（秒）；silent：什么都没听到
    return { ...r, rest: Math.max(0, (enc.T - 1 - end) * FRAME - PAD), silent: !heard && r.words.every(w => w.level === 'bad') };
  }
  return { score, encode };
}

// 读音相近的编码（Lee/Li、Ben/Benn 算同一个）
function sound(w) {
  const m = { b: 1, f: 1, p: 1, v: 1, c: 2, g: 2, j: 2, k: 2, q: 2, s: 2, x: 2, z: 2, d: 3, t: 3, l: 4, m: 5, n: 5, r: 6 };
  let out = w[0] || '', last = m[w[0]];
  for (const ch of w.slice(1)) { const d = m[ch]; if (d && d !== last) out += d; last = d; }
  return out;
}
// 把握（对数）变成 0~1：孩子读对的词多数在 -1 以上，没读或读成别的词多数在 -7 以下
const sure = lp => Math.min(1, Math.max(0, (lp + 7) / 5.6));
// 听写和原句按顺序对上：返回原句每个词对着听写里第几个词（没对上是 -1）和用掉了听写里哪些词。next(i, j) 给出对得上时用掉几个听写的词
function inOrder(n, m, next) {
  const best = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const c = next(i, j);
    best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], c && j + c <= m ? best[i + 1][j + c] + 1 : 0);
  }
  const at = new Array(n).fill(-1), used = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    const c = next(i, j);
    if (c && j + c <= m && best[i][j] === best[i + 1][j + c] + 1) { at[i++] = j; for (let k = 0; k < c; k++) used.add(j++); }
    else if (best[i][j] === best[i + 1][j]) i++; else j++;
  }
  return { at, used };
}
// 把“这句贴上去有多大把握”和“自由听写听到了什么”合起来，给每个词 0~1 的分，整句 0~100
export function grade(ws, heard, names = [], vocab = []) {
  const nameSet = new Set(names.map(n => n.toLowerCase())), known = new Set(vocab), isName = w => nameSet.has(w.key);
  const hw = words(heard || '').map(w => w.key.replace(/'/g, ''));
  const ks = ws.map(w => [w.key, ...(w.also || [])].map(x => x.replace(/[' ]/g, '')));
  // pencil-case 听成 pencil case 这类：相邻两个词拼起来也算
  const { at, used } = inOrder(ws.length, hw.length, (i, j) => ks[i].includes(hw[j]) ? 1 : ks[i].includes(hw[j] + hw[j + 1]) ? 2 : 0);
  // 这个词在听写里该在的位置：前后对上的词之间，还没对上的那些
  const slot = i => {
    const lo = Math.max(-1, ...at.slice(0, i)), hi = Math.min(hw.length, ...at.slice(i + 1).filter(j => j >= 0));
    return hw.filter((h, j) => j > lo && j < hi && !used.has(j) && !ks.flat().includes(h));
  };
  const jumbled = ws.length > 1 && ks.every(k => k.some(x => hw.includes(x)));  // 每个词都听到了，可次序反了
  const out = ws.map(({ also, share = 0, ...w }, i) => {
    let p = sure(w.lp);
    if (at[i] >= 0) p = Math.max(p, 0.9);
    else {
      const here = slot(i), lone = here.length === 1;
      if (share >= 0.05) p = Math.max(p, share >= 0.15 ? 0.6 : 0.4);
      // 听成读音相近的词：声音上也像，才算读得差不多
      if (w.lp > -6 && here.some(h => !known.has(h) && h[0] === ks[i][0][0] && sound(h) === sound(ks[i][0]))) p = Math.max(p, 0.55);
      // 清清楚楚听成了课本里另一个词（bag 读成 book、pink 读成 green），或者读反了意思（can 读成 can't）：不算读对
      if (lone && w.lp < -0.8 && share < 0.15 && here[0].length > 2 && known.has(here[0])) p = Math.min(p, 0.3);
      if (jumbled) p = Math.min(p, 0.1);
    }
    return { ...w, share, p, hit: at[i] >= 0 };
  });
  // 意思读反了（can 读成 can't、cannot、can not）
  out.forEach((w, i) => {
    if (!/^(can|do|does|is|am|are)$/.test(w.key)) return;
    const after = at[i] >= 0 && hw[at[i] + 1] === 'not' && !used.has(at[i] + 1);
    if (after || slot(i).some(h => [w.key + 't', w.key + 'nt', w.key + 'not'].includes(h))) w.p = Math.min(w.p, 0.1);
  });
  // 一个词也没听出来，或只听到一点点：多半没读，贴得上也是巧合
  if (!used.size && hw.length < out.length / 2) out.forEach(w => { if (hw.length || out.length > 1 || (w.lp < -1 && w.share < 0.15)) w.p *= 0.25; });
  // 人名：英文模型听不准拼音名，旁边的词读出来了、这个位置也确实出了声，就算读了。听成另一个人名的不算；说了一大串别的就不是在读这句
  const extra = hw.filter((h, j) => !used.has(j) && !ks.flat().includes(h)).length;
  if (extra <= out.filter(isName).length * 3) out.forEach((w, i) => {
    if (!isName(w) || w.hit) return;
    // 这个位置听到的声音，够不够分给没对上的这几个词
    const here = slot(i); let l = i, r = i;
    while (l > 0 && at[l - 1] < 0) l--;
    while (r + 1 < at.length && at[r + 1] < 0) r++;
    const said = (w.lp > -6 || (w.lp > -10 && here.length > r - l)) && !here.some(h => nameSet.has(h));
    if (said && [out[i - 1], out[i + 1]].some(x => x && (isName(x) ? x.p >= 0.8 : x.p >= 0.5))) w.p = Math.max(w.p, 0.8);
  });
  const f = p => Math.min(1, Math.max(0, (p - 0.1) / 0.6));
  out.forEach(w => (w.level = w.p >= 0.5 ? 'good' : w.p >= 0.25 ? 'ok' : 'bad'));
  const score = Math.round(100 * out.reduce((a, w) => a + f(w.p), 0) / Math.max(1, out.length));
  return { words: out.map(({ share, ...w }) => w), heard: (heard || '').toLowerCase(), score };
}
