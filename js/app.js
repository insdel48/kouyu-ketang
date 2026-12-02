// 页面：首页（课本封面、单元）→ 电子课本（js/reader.js：点读、听整页、跟读打分、表演）；单词游戏（js/words.js）
import { loadBook, book, unitById, unitSpots, cast, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import * as asr from './asr.js';
import { recordAsking, playSamples, audioCtx } from './rec.js';
import { words as splitWords } from './scorer.js';
import { wordsView, wordsKept } from './words.js';
import { reader } from './reader.js';
import { hasKey, takeKeyFromLink, takeKeyFromText, takePendingKey, keyOnlyInMemory, inWeChat, pageUrl } from './pages.js';
import { animate, enter, exit, finished, pop, swap, change, countTo, flipY, ghostView, reduced, ms } from './motion.js';

const $ = s => document.querySelector(s);
const app = $('#app');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  back: '<path d="M15 5l-7 7 7 7"/>', play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.2"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/>', spin: '<path d="M12 3a9 9 0 109 9"/>',
  ear: '<path d="M6 9a6 6 0 1112 0c0 3-2 4-3 5.5S14 19 11.5 19 9 17 9 17"/><path d="M9 9a3 3 0 016 0c0 1.5-1.5 2-1.5 3"/>',
  speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  next: '<path d="M9 5l7 7-7 7"/>', loop: '<path d="M4 11V9a3 3 0 013-3h11l-3-3M20 13v2a3 3 0 01-3 3H6l3 3"/>',
  book: '<path d="M3 5.5Q7.5 4 12 6.5 16.5 4 21 5.5V19q-4.5-1.5-9 1-4.5-2.5-9-1z"/><path d="M12 6.5V20"/>',
  chat: '<path d="M3 5h11v8H8l-3 3v-3H3z"/><path d="M14 9h7v8h-2v3l-3-3h-6v-4"/>',
  abc: '<path d="M3 18l3.5-10L10 18M4.3 14.5h4.4M13 8v10h3a2.5 2.5 0 000-5h-3 2.5a2.2 2.2 0 000-5z"/>',
  slow: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M9.5 3h5"/>', redo: '<path d="M4 12a8 8 0 108-8H8M8 1L5 4l3 3"/>',
  eyeOff: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><path d="M4 4l16 16"/>',
  check: '<path d="M5 13l4 4L19 7"/>', down: '<path d="M5 9l7 7 7-7"/>', autoTurn: '<path d="M4 5.5h9V19H4z"/><path d="M13 5.5l6-2V17l-6 2"/><path d="M15 11h6M18.5 8.5L21 11l-2.5 2.5" stroke-width="1.8"/>',
  del: '<path d="M21 6H9l-6 6 6 6h12a1 1 0 001-1V7a1 1 0 00-1-1z"/><path d="M12 10l4 4M16 10l-4 4"/>',
  card: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 10h8M8 14h5"/>',
  pencil: '<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13 7l4 4"/>',
};
export const icon = (n, cls = 'i') => `<svg class="${cls}${n === 'spin' ? ' spinning' : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
let toastEl = null, toastTimer = 0;
// 提示：从下面浮上来，到点沉下去；还在时来了新的，只换字
export function toast(msg, ms = 2600) {
  if (!msg) return;
  clearTimeout(toastTimer);
  if (!toastEl?.isConnected) {
    document.querySelectorAll('.toast').forEach(x => x.remove());  // 上一条还在退场，别叠着
    toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
    toastEl.innerHTML = '<span class="txt"></span>';
    document.body.append(toastEl);
    swap(toastEl.firstChild, esc(msg), { jump: true });
    enter(toastEl, { dy: 14 });
  } else swap(toastEl.firstChild, esc(msg));
  const me = toastEl;
  toastTimer = setTimeout(() => { if (toastEl === me) toastEl = null; exit(me, { dy: 10 }); }, ms);
}
export const starsHtml = n => `<span class="stars" role="img" aria-label="${n} 颗星">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</span>`;
// 更新一处星星：同一处（key 相同）变多了，多出来的那几颗依次弹出来；换了地方就直接显示
export function setStars(el, n, key, from) {
  if (n == null) { el.replaceChildren(); el._stars = null; return; }
  const old = el._stars, base = from ?? (old?.key === key ? old.n : n);
  el._stars = { key, n };
  if (old?.key === key && old.n === n && from == null) return;
  el.innerHTML = starsHtml(n);
  [...el.querySelectorAll('i.on')].slice(base).forEach((x, i) => pop(x, ms('press') + i * 2 * ms('step')));
}
export const levelOf = s => s >= 85 ? 'good' : s >= 60 ? 'ok' : 'bad';
export const starsOf = s => s >= 85 ? 3 : s >= 60 ? 2 : s >= 40 ? 1 : 0;
export const PRAISE = {
  3: ['太棒啦，读得真准！', '读得真好听！', '太厉害了，拿满三颗星！', '发音真清楚，点赞！'],
  2: ['读得不错，加油！', '很棒，再读一遍能拿三颗星！', '差一点点就满星啦！'],
  1: ['已经读出来啦，跟着原声再试一次！', '加油，再听一遍原声会更准！', '快读对啦，再来一遍吧！'],
  0: ['没关系，先听一遍原声再跟着读', '慢慢来，点“听原声”再听一次', '别着急，听完原声我们再来'],
};
// 等打分时按钮下面写什么：还在下载就写下到多少
export const busyText = () => {
  const s = asr.state;
  if (s.phase === 'ready') return '打分中…';
  return s.total && s.loaded < s.total ? `下载打分 ${Math.round(s.loaded / s.total * 100)}%` : '准备打分…';
};
export const pick = a => a[Math.floor(Math.random() * a.length)];
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// 没录成音：按这台设备说该怎么办
export function micErrorMsg(e) {
  if (e?.name === 'AbortError') return '';  // 等授权时切走了，不用说
  if (e?.message === 'nomic') return inWeChat ? '微信里录不了音：点右上角“···”，选“在浏览器打开”' : '这个浏览器录不了音，请爸爸妈妈换 Chrome 或 Safari 打开';
  if (e?.message === 'noaudio') return '麦克风没有声音进来，再点一次试试';
  if (e?.name === 'NotFoundError') return '没找到麦克风，看看耳机有没有插好';
  if (e?.name === 'NotReadableError') return '麦克风正被别的软件用着，关掉它再试';
  return iOS ? `麦克风没打开：请爸爸妈妈在“设置”里允许 ${/CriOS/i.test(navigator.userAgent) ? 'Chrome' : 'Safari'} 用麦克风`
    : standalone ? '麦克风没打开：请爸爸妈妈长按桌面图标，在应用信息的权限里允许麦克风'
    : '麦克风没打开：请爸爸妈妈点网址左边的图标，把麦克风改成“允许”';
}
const offline = () => navigator.onLine === false;
export const noVoiceMsg = '没听到声音，再读一遍吧';
export function asrErrorMsg() {
  return asr.state.phase === 'error' ? (offline() ? '没连上网，这次先不打分，连上网就自动好' : '打分还没准备好，正在自动再试') : '这次没打上分，再读一遍吧';
}
export function avatar(who) {
  const c = cast(who);
  return `<span class="ava" style="background:${c.color}" aria-hidden="true">${esc(c.icon)}</span>`;
}

let cleanup = [];
export function onLeave(f) { cleanup.push(f); }
function leave() { sound.stop(); cleanup.forEach(f => { try { f(); } catch {} }); cleanup = []; }

/* ---------- 打分包状态 ---------- */
// 只在要打分、又还没准备好的时候出现；准备好了自己收起
export function asrBanner(host) {
  const el = document.createElement('div'); el.className = 'banner'; el.setAttribute('role', 'status'); el.hidden = true;
  const text = s => s.phase === 'error' ? (offline() ? '没连上网，打分先歇一会儿，连上网就自动好。听和读照常能用。' : '打分还没准备好，正在自动再试。听和读照常能用。')
    : s.total && s.loaded < s.total ? `第一次用打分要下载约 80MB，只下一次：<span class="num">${Math.round(s.loaded / s.total * 100)}</span>%` : '正在准备打分…';
  // 出现、收起时，下面的内容滑过去，不突然一跳
  const show = on => {
    if (el.hidden === !on) return;
    if (!el.isConnected) { el.hidden = !on; return; }
    const below = [...el.parentElement.children].slice([...el.parentElement.children].indexOf(el) + 1);
    flipY(below, () => { el.hidden = !on; });
    if (on) enter(el, { dy: -8 });
  };
  let slow = 0;
  const off = asr.onState(s => {
    const wait = s.phase === 'loading' || s.phase === 'error';
    el.classList.toggle('err', s.phase === 'error');
    if (wait) el.innerHTML = text(s);
    clearTimeout(slow);
    if (!wait) show(false);
    else if (!el.hidden || s.phase === 'error' || s.total && s.loaded < s.total) show(true);
    else slow = setTimeout(() => show(true), 1500);  // 本机已有的，一两秒就好，不闪这一条
  });
  host.prepend(el);
  return () => { off(); clearTimeout(slow); };
}

/* ---------- 读单词：跟读 + 打分 ---------- */
// items: [{key, en, cn, pic?}]；prefix: 成绩存储前缀
export function drill(root, items, { prefix = 'r:', start = 0, onIndex = () => {}, onNext } = {}) {
  let idx = Math.min(start, items.length - 1), last = null, done = false;
  let busy = false, starting = false, dropped = false, rec = null, mine = null, playing = null, playToken = 0, closed = false;
  const scoreKey = it => prefix + it.key;
  const idleTip = '听完原声，点红按钮跟着读';
  const $$ = s => root.querySelector(s);
  const offAsr = asr.onState(() => { if (busy && !closed) label(busyText(), true); });
  const label = (t, jump) => swap($$('#miclab'), esc(t), { jump });  // 百分比直接跳数
  const micIcon = n => swap($$('#mic .c'), icon(n), { s: 0.6 });
  const idleLabel = () => last ? '再读一遍' : '点我读';

  async function playOrig(guideAfter = false) {
    if (starting || closed) return;
    if (rec) drop();
    if (!guideAfter && $$('#orig')?.classList.contains('on')) return stopAll();  // 正放着，再点就停
    const it = items[idx];
    stopAll();
    const my = ++playToken;
    $$('#orig')?.classList.add('on');
    $$('#mic')?.classList.remove('guide');
    const ok = await sound.play(it.key, { slow: last?.score < 60 });  // 刚才没读准：放慢带读
    if (my !== playToken || closed) return;
    $$('#orig')?.classList.remove('on');
    if (ok && guideAfter && !last) $$('#mic')?.classList.add('guide');
  }
  async function playMine() {
    if (rec || starting || closed || !mine) return;
    if (playing) return stopAll();
    stopAll();
    const my = ++playToken;
    $$('#mine')?.classList.add('on');
    playing = playSamples(mine.samples, mine.rate);
    await playing.ended;
    if (my === playToken && !closed) { playing = null; $$('#mine')?.classList.remove('on'); }
  }
  // 正录着就去听、去别的词：这次不要了
  function drop() { dropped = true; rec.stop(); }
  function stopAll() {
    playToken++;
    sound.stop();
    playing?.stop(); playing = null;
    $$('#orig')?.classList.remove('on');
    $$('#mine')?.classList.remove('on');
  }

  // 外框只画一次；换词只换卡片，打分只动词的颜色、星星和分数
  function frame() {
    done = false;
    return `<div class="drill">
      <div class="slot-card"></div>
      <div class="ctrl">
        <button class="sbtn" id="orig"><span class="c">${icon('speaker')}</span>听原声</button>
        <button class="mic" id="mic"><span class="ring"></span><span class="c">${icon('mic')}</span><span id="miclab">点我读</span></button>
        <button class="sbtn" id="mine" disabled><span class="c">${icon('ear')}</span>听我读的</button>
      </div>
      <div class="result" id="res" aria-live="polite"></div>
      <div class="nav">
        <button class="btn" id="prev">${icon('back')}上一个</button>
        <span class="pill" id="pos"></span>
        <button class="btn" id="next"><span class="tx"></span>${icon('next')}</button>
      </div>
      <div class="dots">${items.map((x, i) => `<button class="dot" data-go="${i}">${i + 1}</button>`).join('')}</div></div>`;
  }
  function bindFrame() {
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    $$('#orig').onclick = () => playOrig(false);
    $$('#mine').onclick = () => playMine();
    $$('#prev').onclick = () => go(idx - 1);
    $$('#next').onclick = () => { if (starting) return; idx === items.length - 1 ? finish() : go(idx + 1); };
    $$('#mic').onclick = () => rec ? rec.stop() : startRec();
  }
  function card(dir) {
    const it = items[idx];
    const slot = $$('.slot-card');
    change(slot, `<div class="card tap" role="button" tabindex="0" aria-label="听原声">
        ${it.pic ? `<div class="pic">${picHtml(it.pic)}</div>` : ''}
        <div class="big en center-t" lang="en">${splitWords(it.en).map((w, i) => `<span class="w" style="--i:${Math.min(i, 8)}">${esc(w.show)}</span>`).join(' ')}</div>
        <div class="zh center-t">${esc(it.cn)}</div></div>`, dir);
    slot.querySelector('.card').onclick = () => playOrig(false);
    slot.querySelector('.card').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playOrig(false); } };
    onIndex(idx);
    $$('#mic').classList.remove('guide');
    label(idleLabel()); micIcon('mic');
    $$('#mine').disabled = !mine;
    result(null);
    swap($$('#pos'), `${idx + 1} / ${items.length}`);
    swap($$('#next .tx'), idx === items.length - 1 ? '完成' : '下一个');
    $$('#prev').disabled = !idx;
    $$('#next').classList.remove('main');
    dots();
  }
  function dots() {
    root.querySelectorAll('.dot').forEach((d, i) => {
      const b = store.best(scoreKey(items[i]));
      d.classList.toggle('cur', i === idx);
      if (i === idx) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
      ['good', 'ok', 'bad'].forEach(l => d.classList.toggle(l, b != null && levelOf(b) === l));
      d.setAttribute('aria-label', `第 ${i + 1} 个${b == null ? '' : '，最好 ' + b + ' 分'}`);
    });
  }
  function result(r, tip = idleTip, better = false) {
    const box = $$('#res'); if (!box) return;
    if (!r) { if (box.dataset.tip !== tip) { box.dataset.tip = tip; change(box, `<div class="tip">${esc(tip)}</div>`, 0); } return; }
    delete box.dataset.tip;
    const s = starsOf(r.score);
    const hasOk = r.words?.some(w => w.level === 'ok'), hasBad = r.words?.some(w => w.level === 'bad');
    const colorTip = hasOk && hasBad ? '橙色和红色的词，点“听原声”再听听'
      : hasBad ? '红色的词没读准，点“听原声”再听听'
      : hasOk ? '橙色的词还可以更准，点“听原声”再听听' : '';
    change(box, `<div class="score ${levelOf(r.score)}"><span class="num" aria-hidden="true"></span><small>分</small><span class="sr">${r.score} 分</span></div><span class="st"></span><div class="praise">${better ? '超过上次啦！' : ''}${esc(pick(PRAISE[s]))}</div>
      ${colorTip ? `<div class="hint-row">${colorTip}</div>` : ''}
      ${r.heard && (s < 3 || colorTip) ? `<div class="heard en">刚才听成：${esc(r.heard)}</div>` : ''}`, 0);
    setStars(box.querySelector('.st'), s, 'res', 0);
    countTo(box.querySelector('.num'), r.score);
  }
  let turn = 0;  // 换词就作废还没回来的打分（分数照记，只是不显示）
  function go(i) {
    if (starting || closed) return;
    if (busy && !done && Math.max(0, Math.min(items.length - 1, i)) === idx) return playOrig(false);  // 正在打分的就是这个词：只再听一遍
    if (rec) drop();
    turn++; busy = false; $$('#mic')?.classList.remove('busy');
    const to = Math.max(0, Math.min(items.length - 1, i));
    if (to === idx && !done && !last) return playOrig(true);
    stopAll();
    const dir = to === idx ? 0 : to > idx ? 1 : -1;
    idx = to; last = null; mine = null;
    if (done) { change(root, frame(), -1); bindFrame(); }
    card(dir);
    playOrig(true);
  }
  async function startRec() {
    if (busy || starting || rec || closed) return;
    starting = true;
    const my = turn;
    stopAll(); audioCtx();
    asr.load().catch(() => {});
    const it = items[idx], btn = $$('#mic');
    btn.classList.remove('guide');
    label('准备录音…');
    let r0;
    try {
      r0 = await recordAsking({ text: it.en, onLevel: v => btn.style.setProperty('--lv', 1 + v * 0.6) }, () => label('请点“允许”'));
    } catch (e) {
      starting = false;
      if (closed) return;
      label(idleLabel());
      result(null, micErrorMsg(e) || idleTip);
      return;
    }
    starting = false;
    if (closed) { r0.stop(); return; }
    rec = r0;
    btn.classList.add('rec'); micIcon('stop'); label('大声读吧');
    if (last) { last = null; root.querySelectorAll('.big .w').forEach(w => w.classList.remove('good', 'ok', 'bad')); $$('#next').classList.remove('main'); }
    result(null, '正在听…说完会自动打分');
    const r = await rec.finished; rec = null;
    if (closed) return;
    btn.classList.remove('rec'); btn.style.removeProperty('--lv');
    if (dropped) { dropped = false; if (my === turn) { micIcon('mic'); label(idleLabel()); result(null); } return; }
    if (r.slip) { micIcon('mic'); label(idleLabel()); result(null); return; }
    const keep = on => { if (closed || done || my !== turn) return; mine = on ? r : null; $$('#mine').disabled = !on; };
    if (!r.silent) keep(true);
    if (!r.res) { busy = true; btn.classList.add('busy'); micIcon('spin'); label(busyText()); }  // 边读边认时多半已经有分了，不用等
    const settle = () => { busy = false; btn.classList.remove('busy'); micIcon('mic'); };
    try {
      const res = await r.score();
      keep(!res.silent);
      if (res.silent) { if (!closed && !done && my === turn) { settle(); label(idleLabel()); result(null, noVoiceMsg); } return; }
      const prev = store.best(scoreKey(it));
      store.record(scoreKey(it), res.score);
      if (closed) return;
      if (done) { busy = false; finish(); return; }  // 已经到总结页：把这个分补上
      if (my !== turn) { dots(); return; }
      last = res;
      sound.ding(res.score >= 60);
      settle(); label(idleLabel());
      root.querySelectorAll('.big .w').forEach((w, i) => { const l = res.words[i]?.level; if (l) w.classList.add(l); });
      result(res, '', prev != null && res.score > prev); dots();
      $$('#next').classList.toggle('main', res.score >= 60);
    } catch {
      if (closed || done || my !== turn) return;
      settle(); label(idleLabel()); result(null, asrErrorMsg());
    }
  }
  function finish() {
    stopAll(); done = true;
    const keys = items.map(scoreKey), got = keys.map(store.best).filter(v => v != null);
    const avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 0;
    const st = store.stars(keys);
    const allDone = got.length === items.length;
    change(root, `<div class="done card"><span class="st"></span><h3>${allDone ? '单词全读完啦！' : `还有 ${items.length - got.length} 个没读`}</h3>
      <div class="zh">${got.length ? `${allDone ? '' : `已读 ${got.length} 个，`}平均 ${avg} 分` : '还没开始读，点下面去试试吧'}</div>
      <div class="nav wrap-c">
        <button class="btn" id="again">${icon('redo')}再来一遍</button>
        ${allDone ? `<button class="btn main" id="on">${esc(onNext.label)}${icon('next')}</button>` : '<button class="btn main" id="miss">去读剩下的</button>'}</div></div>`, 1);
    onIndex(0);
    setStars(root.querySelector('.st'), st, 'done', 0);
    $$('#again').onclick = () => go(0);
    const o = $$('#on'); if (o) o.onclick = onNext.go;
    const m = $$('#miss'); if (m) m.onclick = () => go(keys.findIndex(k => store.best(k) == null));
  }
  // 切走了：不再放、不再录，回来还在这个词
  const onHide = () => { if (document.hidden) { stopAll(); if (rec) { dropped = true; rec.stop(); } } };
  document.addEventListener('visibilitychange', onHide);
  const dispose = () => { closed = true; rec?.stop(); stopAll(); offAsr(); document.removeEventListener('visibilitychange', onHide); };
  root.innerHTML = frame(); bindFrame(); card(0); playOrig(true);
  return dispose;
}

/* ---------- 页面 ---------- */
// 首页：课本封面 + 接着上次那页 + 各单元（点了翻到那个单元的第一页）
function home() {
  const keyOk = hasKey();
  const last = store.get('page', 1);
  const total = book.units.reduce((a, u) => a + store.stars(unitKeys(u)), 0);
  const units = keyOk ? book.units : book.units.filter(u => u.words?.length);
  // 复习单元的英文名和编号是同一句，只写一遍
  const inner = u => `<span class="no">${esc(u.no)}</span>${u.title.startsWith('Revision') ? `<span class="t">${esc(u.cn)}</span>` : `<span class="t en" lang="en">${esc(u.title)}</span><span class="cn">${esc(u.cn)}</span>`}
    <span class="foot"><span class="pics">${(u.words || []).slice(0, 6).map(w => picHtml(w.pic)).join('')}</span>${keyOk ? `<span class="us" data-u="${u.id}"></span>` : ''}</span>`;
  // 微信里带着钥匙打开的：只留这一句，地址别变，换到浏览器时钥匙还在
  if (inWeChat && location.hash.startsWith('#k=')) {
    app.innerHTML = `<header class="hero"><div class="wrap"><div><h1>口语小课堂</h1><p>翻开课本，点一点就会读</p></div>${heroArt()}</div></header>
      <main class="wrap"><div class="card gate"><b>点右上角“···”，选“在浏览器打开”</b><p class="zh">微信里录不了音，也记不住课本。换到浏览器打开一次，以后直接点开就能用。</p></div></main>`;
    return;
  }
  app.innerHTML = `<header class="hero"><div class="wrap">
      <div><h1>口语小课堂</h1><p>翻开课本，点一点就会读</p>
        <div class="bookcard"><span><b>${esc(book.book.title)}</b><span>${esc(book.book.sub)}</span></span></div>
        ${total ? `<span class="total">★ 已得 <span class="num" id="total"></span> 颗星</span>` : ''}</div>
      ${keyOk ? `<a class="cover-big" href="#p${last}" aria-label="打开课本"><img alt="课本封面"></a>` : heroArt()}</div></header>
    <main class="wrap">
      ${inWeChat ? `<div class="card gate"><b>点右上角“···”，选“在浏览器打开”</b><p class="zh">微信里录不了音，也记不住课本。换到浏览器打开，以后直接点开就能用。</p></div>` : ''}
      ${keyOk ? `<div class="center mt"><a class="btn main big-btn" href="#p${last}">${icon('book')}${last > 3 ? `接着读 第 ${last - 3} 页` : '打开课本'}</a></div>`
        : inWeChat ? '' : `<div class="card gate"><b>第一次用，请爸爸妈妈把课本装进来</b><p class="zh">复制家里收到的课本链接，回到这里点一下。装好以后，这台设备一直能用。</p><button class="btn main big-btn" id="paste">粘贴课本链接</button></div>`}
      <h2 class="sec">${keyOk ? '单元' : '先玩玩单词游戏'}</h2>
      <div class="units">${units.map(u => `<div class="unit">
        <a class="unit-main" href="${keyOk ? `#p${u.pages[0]}` : `#${u.id}/words`}">${inner(u)}</a>
        ${keyOk && u.words?.length ? `<a class="pill btn-pill" href="#${u.id}/words">${icon('abc')} 单词游戏</a>` : ''}</div>`).join('')}</div>
      <p class="tip note">${esc(book.book.note || '')}</p></main>`;
  const pb = $('#paste');
  if (pb) pb.onclick = async () => {
    let t = '';
    pb.disabled = true; pb.textContent = '正在装课本…';
    const back = () => { pb.disabled = false; pb.textContent = '粘贴课本链接'; };
    try { t = await navigator.clipboard.readText(); } catch { t = prompt('把课本链接粘贴到这里') || ''; if (!t) return back(); }  // 读不到剪贴板：自己粘贴
    keyToast(await takeKeyFromText(t) ?? 'none');
    if (hasKey()) route(); else back();
  };
  // 从书里回来，新得的星星当面亮起来
  const seen = homeSeen;
  homeSeen = { total, units: Object.fromEntries(book.units.map(u => [u.id, store.stars(unitKeys(u))])) };
  if (total) countTo($('#total'), total, Math.min(total, seen?.total ?? total));
  // 书缩回封面、首页露出来以后再亮
  const was = k => Math.min(homeSeen.units[k], seen?.units[k] ?? 3);
  app.querySelectorAll('.us').forEach(el => setStars(el, was(el.dataset.u), 'u'));
  setTimeout(() => app.querySelectorAll('.us').forEach(el => setStars(el, homeSeen.units[el.dataset.u], 'u')), ms('swap'));
  if (!keyOk) return;
  const t0 = performance.now();
  pageUrl(1).then(async u => { const img = app.querySelector('.cover-big img'); if (!img) return; img.src = u; await img.decode(); if (performance.now() - t0 < 120) img.style.transition = 'none'; img.classList.add('in'); }).catch(() => {});
  // 手指按下去就先把要看的那页解开，书打开时图已经在了
  app.querySelectorAll('a[href^="#p"]').forEach(a => {
    const n = +a.getAttribute('href').slice(2);
    a.addEventListener('pointerdown', () => { [n, n + 1].forEach(p => pageUrl(p).catch(() => {})); });
    a.addEventListener('click', () => { origin = a.closest('.unit') || app.querySelector('.cover-big img');
      const r = origin.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= innerHeight) origin = a;  // 封面滚出去了：从按的按钮打开
    });
  });
  [last, last + 1].forEach(p => pageUrl(p).catch(() => {}));
}
let homeSeen = null, origin = null;
function keyToast(r) {
  if (r === true && !inWeChat) toast('课本装好了，以后直接打开就能用', 4000);
  if (r === false) toast('这个链接打不开课本，请爸爸妈妈重新发一次', 5000);
  if (r === 'net') toast('没连上网，连上以后会自己装好', 5000);
  if (r === 'mem') toast('课本打开了，但这个隐私窗口一关就忘。换到平常用的窗口打开一次，以后就能一直用', 6000);
  if (r === 'none') toast('没找到课本链接：先长按家里收到的链接，点“复制”，再回来点这里', 6000);
}
const unitKeys = u => unitSpots(u).map(id => 'r:' + id);

function bar(title, sub, backTo) {
  return `<div class="bar"><div class="wrap"><a class="back" href="${backTo}" aria-label="返回">${icon('back')}</a><h2>${esc(title)}<small>${esc(sub)}</small></h2></div></div>`;
}

// 单词游戏（读记写用练），从书页或首页进入，返回回到这个单元的书页
let wordsFrom = null; try { wordsFrom = sessionStorage.getItem('wordsFrom'); } catch {}  // 从哪儿进来的：课本或首页，返回就回哪儿
function wordsPage(u, step) {
  const to = wordsFrom ?? '#';
  app.innerHTML = `${bar('单词游戏', u.no + ' · ' + u.title, to)}<main class="wrap"><div id="v" class="vstack top"></div></main>`;
  wordsView($('#v'), u, step, () => { location.hash = to; }, to === '#' ? '回到首页' : '回到课本');
}

/* ---------- 页面切换 ---------- */
// 首页 → 课本：书从点的那张封面（或单元卡片）放大打开；回首页，书缩回封面。
// 课本／首页 ↔ 单词游戏：往里走从右边进，返回从左边回。旧页面在影子层里退场，随时可以再点。
const DEPTH = { home: 0, reader: 1, words: 2 };
let view = null, homeY = 0;
const between = (from, to) => {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (!a.width || !b.width) return null;
  const k = a.height / b.height;
  return `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${k})`;
};
function route() {
  const h = location.hash.slice(1), pm = h.match(/^p(\d+)$/), [uid, f, arg] = h.split('/');
  const u = uid && unitById(uid);
  const kind = pm && hasKey() ? 'reader' : u && f === 'words' && u.words?.length ? 'words' : 'home';
  if (kind === 'reader' && view?.kind === 'reader') { view.api.go(+pm[1]); return; }  // 已经在书里：翻过去
  if (kind === 'home' && view && canReload()) return reloadOnce();
  const prev = view, from = origin?.isConnected ? origin : null;
  const src = from && from.getBoundingClientRect();
  if (prev?.kind === 'home') homeY = scrollY;
  if (kind === 'words' && prev && prev.kind !== 'words') {
    wordsFrom = prev.kind === 'reader' ? '#p' + store.get('page', 1) : '#';
    try { sessionStorage.setItem('wordsFrom', wordsFrom); } catch {}
  }
  leave();
  const ghost = prev ? ghostView(app) : (app.replaceChildren(), null);
  document.body.classList.toggle('reading', kind === 'reader');
  let api = null;
  if (kind === 'reader') api = reader(app, +pm[1]);
  else if (kind === 'words') wordsPage(u, arg);
  else home();
  view = { kind, api };
  window.scrollTo(0, kind === 'home' && prev ? homeY : 0);
  origin = null;
  if (!ghost) { [...app.children].forEach(x => enter(x)); return; }
  const gone = [];
  if (kind === 'reader' && prev.kind === 'home') {
    const to = api.lift.getBoundingClientRect(), bookR = api.book.getBoundingClientRect();
    if (src?.width && bookR.width && !reduced()) {
      const k = src.height / bookR.height;
      animate(api.lift, [{ transform: `translate(${src.left + src.width / 2 - (to.left + to.width / 2)}px,${src.top + src.height / 2 - (to.top + to.height / 2)}px) scale(${k})` }, { transform: 'none' }], { t: 'move', e: 'move' });
    }
    animate(app.firstElementChild, [{ opacity: 0 }, { opacity: 1 }], { t: 'press' });
    gone.push(animate(ghost, [{ opacity: 1 }, { opacity: 0 }], { t: 'swap', fill: 'forwards' }));
  } else if (kind === 'home' && prev.kind === 'reader') {
    const cover = app.querySelector('.cover-big img'), r = cover?.getBoundingClientRect();
    const lift = prev.api.lift, at = getComputedStyle(lift).transform;
    lift.style.transition = 'none'; lift.style.transform = '';  // 书正被面板托着：从托着的地方缩回去
    const tf = r && r.bottom > 0 && r.top < innerHeight && !reduced() ? between(cover, lift) : null;
    if (tf) gone.push(animate(lift, [{ transform: at }, { transform: tf }], { t: 'move', e: 'move', fill: 'forwards' }));
    // 书以外的先退，首页早点露出来
    ghost.querySelectorAll('.rbar, .rfoot, .pgbtn, .sheet').forEach(x => animate(x, [{ opacity: 1 }, { opacity: 0 }], { t: 'press', fill: 'forwards' }));
    ghost.querySelector('.reader').style.background = 'transparent';
    gone.push(animate(lift, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { t: 'move', fill: 'forwards' }));
    [...app.children].forEach(x => animate(x, [{ opacity: 0 }, { opacity: 1 }], { t: 'swap' }));
  } else {
    const dir = Math.sign(DEPTH[kind] - DEPTH[prev.kind]);
    [...app.children].forEach(x => enter(x, { dx: 36 * dir, t: 'move' }));
    gone.push(animate(ghost, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-36 * dir}px)` }], { t: 'swap', e: 'in', fill: 'forwards' }));
  }
  Promise.all(gone.map(finished)).then(() => ghost.remove());
}

function heroArt() {
  return `<svg class="hero-art" viewBox="0 0 300 220" role="img" aria-label="打开的课本，冒出对话气泡">
    <ellipse cx="150" cy="200" rx="120" ry="12" fill="#0002"/>
    <path d="M30 70 Q90 52 150 74 V196 Q90 174 30 192Z" fill="#fff" stroke="#3b2a00" stroke-width="3"/>
    <path d="M270 70 Q210 52 150 74 V196 Q210 174 270 192Z" fill="#fffdf6" stroke="#3b2a00" stroke-width="3"/>
    <path d="M150 74 V196" stroke="#3b2a00" stroke-width="3"/>
    ${[96, 112, 128, 144].map(y => `<path d="M48 ${y} Q90 ${y - 10} 134 ${y + 6}" stroke="#e9d9ad" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M166 ${y + 6} Q210 ${y - 10} 252 ${y}" stroke="#e9d9ad" stroke-width="6" fill="none" stroke-linecap="round"/>`).join('')}
    <g><rect x="40" y="8" width="96" height="44" rx="20" fill="#ff6a3d"/><path d="M80 50 l10 16 l6 -16z" fill="#ff6a3d"/>
      <text x="88" y="38" text-anchor="middle" font-family="Andika, sans-serif" font-weight="700" font-size="22" fill="#fff">Hello!</text></g>
    <g><rect x="170" y="0" width="104" height="44" rx="20" fill="#3a7bff"/><path d="M206 42 l-8 18 l18 -18z" fill="#3a7bff"/>
      <text x="222" y="30" text-anchor="middle" font-family="Andika, sans-serif" font-weight="700" font-size="22" fill="#fff">Hi, I'm…</text></g>
    <circle cx="150" cy="120" r="22" fill="#ffc83a" stroke="#3b2a00" stroke-width="3"/><path d="M142 116 v8 M158 116 v8" stroke="#3b2a00" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}

// 第一次装好后台脚本要刷新一次，多线程打分才生效。孩子已经点上了就不打断：等回到首页、手上没事时再刷新
let touched = false, reloadDue = false;
addEventListener('pointerdown', () => { touched = true; }, { once: true });
addEventListener('keydown', () => { touched = true; }, { once: true });
const canReload = () => reloadDue && !wordsKept() && !keyOnlyInMemory();  // 单词做到一半的不刷新
function reloadOnce() { sessionStorage.setItem('coi', '1'); location.reload(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && view?.kind === 'home' && canReload()) reloadOnce(); });

// 启动：先认家庭链接里的钥匙（要在后台脚本刷新页面之前做完），再装后台脚本、打开课本
(async () => {
  const keyRes = await takeKeyFromLink() ?? await takePendingKey();
  // 刚才没装成的：连上网就装；网在、只是服务一时没应，隔一会儿再试
  const retryKey = async () => { const r = await takePendingKey(); if (r != null && r !== 'net') { keyToast(r); if (view?.kind === 'home') route(); } };
  addEventListener('online', retryKey);
  setInterval(() => { if (!document.hidden) retryKey(); }, 15000);
  if ('serviceWorker' in navigator && isSecureContext) {
    // 离线缓存 + 多线程打分
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
      if (crossOriginIsolated || sessionStorage.getItem('coi')) return;
      reloadDue = true;
      if (!touched && canReload()) reloadOnce();
    }).catch(() => {});
  }
  try { await loadBook(); } catch {
    app.innerHTML = `<div class="empty"><p>${offline() ? '没连上网，课本还没打开。连上网会自动打开。' : '课本暂时没打开，点下面再试一次。'}</p><button class="btn main" id="reload">${icon('redo')}再试一次</button></div>`;
    enter(app.firstElementChild);
    $('#reload').onclick = () => location.reload();
    addEventListener('online', () => location.reload());
    return;
  }
  sound.setFail(() => toast(offline() ? '没连上网，这句还没存到本机，连上网就能听' : '这句刚才没放出来，再点一下试试'));
  // 页面已经开着时再点家庭链接，只是地址 # 后面变了、页面不会重新加载：这里也要认钥匙
  addEventListener('hashchange', async () => {
    if (location.hash.startsWith('#k=')) keyToast(await takeKeyFromLink());
    route();
  });
  route();
  keyToast(keyRes);
  // 连着 Wi-Fi 时，先悄悄把打分准备好，孩子第一次跟读不用等
  const c = navigator.connection;
  if (hasKey() && !c?.saveData && ['wifi', 'ethernet'].includes(c?.type)) setTimeout(() => asr.load().catch(() => {}), 15000);
})();
