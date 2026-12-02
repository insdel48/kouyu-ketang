// 跟读打分的核心：Whisper 听录音，按课文原句逐个词算“像不像”。网页的 worker 和 tools/asr-test.mjs 共用。
// 做法：把原句当作答案喂给解码器（一次前向），看每个词的每一小段，模型在听到这段录音后有多大把握是它。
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

export async function makeScorer(T, id, opts) {
  const { AutoTokenizer, AutoProcessor, WhisperForConditionalGeneration, Tensor } = T;
  const [tok, proc, model] = await Promise.all([
    AutoTokenizer.from_pretrained(id, opts),
    AutoProcessor.from_pretrained(id, opts),
    WhisperForConditionalGeneration.from_pretrained(id, opts),
  ]);
  const PREFIX = [50257, 50362]; // <|startoftranscript|> <|notimestamps|>（英文版模型）

  // audio: 16kHz 单声道 Float32Array；target: 课文原句
  async function score(audio, target, names = []) {
    const ws = words(target);
    const { input_features } = await proc(audio);
    // “听”的部分（编码器）最费时，只算一次，打分和听写共用
    const { encoder_outputs } = await model._prepare_encoder_decoder_kwargs_for_generation({
      inputs_tensor: input_features, model_inputs: { input_features }, model_input_name: 'input_features', generation_config: model.generation_config,
    });
    // 逐词编码，记住每个词占哪几个 token（词前带空格，和 Whisper 输出习惯一致）
    const ids = [], owner = [];
    ws.forEach((w, i) => {
      const t = tok.encode((i ? ' ' : ' ') + w.show.replace(/[^A-Za-z0-9'’,.!?-]/g, ''), { add_special_tokens: false });
      t.forEach(x => { ids.push(x); owner.push(i); });
    });
    const all = [...PREFIX, ...ids];
    const dec = new Tensor('int64', BigInt64Array.from(all.map(BigInt)), [1, all.length]);
    const out = await model({ encoder_outputs, decoder_input_ids: dec });
    const L = out.logits, V = L.dims[2], data = L.data;
    const per = ws.map(() => []);
    for (let j = 0; j < ids.length; j++) {
      const row = (PREFIX.length - 1 + j) * V;
      let mx = -Infinity;
      for (let v = 0; v < V; v++) if (data[row + v] > mx) mx = data[row + v];
      let sum = 0;
      for (let v = 0; v < V; v++) sum += Math.exp(data[row + v] - mx);
      const p = Math.exp(data[row + ids[j]] - mx) / sum;
      per[owner[j]].push(p);
    }
    // 词分 = 这个词各段把握的几何平均（0~1）；标点 token 不拖分
    const wordScores = per.map(ps => ps.length ? Math.exp(ps.reduce((a, p) => a + Math.log(Math.max(p, 1e-6)), 0) / ps.length) : 1);
    // 再自由听写一遍，用来显示“我听到的是”
    const gen = await model.generate({ input_features, encoder_outputs, max_new_tokens: 48 });
    const heard = tok.batch_decode(gen, { skip_special_tokens: true })[0].trim();
    return grade(ws.map((w, i) => ({ ...w, p: wordScores[i] })), heard, names);
  }
  return { score };
}

// 读音相近的编码（Lee/Li、Ben/Benn 算同一个）
function sound(w) {
  const m = { b: 1, f: 1, p: 1, v: 1, c: 2, g: 2, j: 2, k: 2, q: 2, s: 2, x: 2, z: 2, d: 3, t: 3, l: 4, m: 5, n: 5, r: 6 };
  let out = w[0] || '', last = m[w[0]];
  for (const ch of w.slice(1)) { const d = m[ch]; if (d && d !== last) out += d; last = d; }
  return out;
}
// 把“模型有多大把握”和“自由听写听到了什么”合起来，给每个词 0~1 的分，整句 0~100
export function grade(ws, heard, names = []) {
  const nameSet = new Set(names.map(n => n.toLowerCase()));
  const noSpeech = !heard || /^[\[(].*[\])]$/.test(heard.trim());
  const hw = noSpeech ? [] : words(heard).map(w => w.key.replace(/'/g, ''));
  let used = new Set(), matched = 0;
  const out = ws.map(w => {
    const k = w.key.replace(/'/g, '');
    let j = hw.findIndex((h, i) => !used.has(i) && h === k);
    let near = false;
    // pencil-case 听成 pencil case、teddy 和 bear 这类：相邻两个词拼起来也算
    if (j < 0) { const t = hw.findIndex((h, i) => !used.has(i) && !used.has(i + 1) && h + (hw[i + 1] || '') === k); if (t >= 0) { used.add(t + 1); j = t; } }
    if (j < 0) { j = hw.findIndex((h, i) => !used.has(i) && h[0] === k[0] && sound(h) === sound(k)); near = j >= 0; }
    let p = w.p;
    if (j >= 0) { used.add(j); matched++; p = Math.max(p, near ? 0.85 : 0.9); }
    else p = p * p;
    return { ...w, p };
  });
  if (!matched) out.forEach(w => (w.p *= 0.3));
  // 人名：前后的词读出来了，就认为名字也读了（拼音名英文模型听不准，不冤枉孩子）
  else out.forEach((w, i) => { if (nameSet.has(w.key) && (out[i - 1]?.p >= 0.5 || out[i + 1]?.p >= 0.5 || matched >= out.length / 2)) w.p = Math.max(w.p, 0.8); });
  const f = p => Math.min(1, Math.max(0, (p - 0.1) / 0.5));
  out.forEach(w => (w.level = w.p >= 0.5 ? 'good' : w.p >= 0.25 ? 'ok' : 'bad'));
  const score = Math.round(100 * out.reduce((a, w) => a + f(w.p), 0) / out.length);
  return { words: out, heard: noSpeech ? '' : heard, score };
}
