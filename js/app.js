// 页面：首页（课本封面、单元）→ 电子课本（js/reader.js：点读、听整页、跟读打分、表演）；单词游戏（js/words.js）
import { loadBook, book, unitById, unitSpots, cast, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import * as asr from './asr.js';
import { record, to16k, playSamples, audioCtx } from './rec.js';
import { words as splitWords } from './scorer.js';
import { wordsView } from './words.js';
import { reader } from './reader.js';
import { hasKey, takeKeyFromLink, pageUrl } from './pages.js';
import { animate, enter, exit, finished, pop, swap, change, countTo, flipY, ghostView, reduced } from './motion.js';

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
  check: '<path d="M5 13l4 4L19 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
  del: '<path d="M21 6H9l-6 6 6 6h12a1 1 0 001-1V7a1 1 0 00-1-1z"/><path d="M12 10l4 4M16 10l-4 4"/>',
  card: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 10h8M8 14h5"/>',
  pencil: '<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13 7l4 4"/>',
};
export const icon = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
let toastEl = null, toastTimer = 0;
// 提示：从下面浮上来，到点沉下去；还在时来了新的，只换字
export function toast(msg, ms = 2600) {
  clearTimeout(toastTimer);
  if (!toastEl?.isConnected) {
    toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
    toastEl.innerHTML = '<span class="txt"></span>';
    document.body.append(toastEl);
    toastEl.firstChild.textContent = msg;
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
  [...el.querySelectorAll('i.on')].slice(base).forEach((x, i) => pop(x, i * 90));
}
export const levelOf = s => s >= 85 ? 'good' : s >= 60 ? 'ok' : 'bad';
export const starsOf = s => s >= 85 ? 3 : s >= 65 ? 2 : s >= 40 ? 1 : 0;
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
export function micErrorMsg(e) {
  if (e?.message === 'nomic') {
    return /MicroMessenger/i.test(navigator.userAgent)
      ? '微信里没法录音，请点右上角菜单，选“在浏览器打开”'
      : '当前浏览器没法录音，请换系统自带浏览器或 Chrome 打开';
  }
  if (e?.name === 'NotFoundError') return '没找到麦克风，请检查平板或耳机有没有接好';
  return '还没开麦克风权限：点网址最左边的图标，允许用麦克风后再试';
}
export function asrErrorMsg() {
  return asr.state.phase === 'error'
    ? '打分包没下好，请检查网络后点右上角重试'
    : '这次没打上分，再读一遍吧';
}
export function avatar(who) {
  const c = cast(who);
  return `<span class="ava" style="background:${c.color}" aria-hidden="true">${esc(c.icon)}</span>`;
}

let cleanup = [];
export function onLeave(f) { cleanup.push(f); }
function leave() { sound.stop(); cleanup.forEach(f => { try { f(); } catch {} }); cleanup = []; }

/* ---------- 打分包状态 ---------- */
function asrPill() {
  const el = document.createElement('button'); el.type = 'button'; el.className = 'pill';
  let last = null;
  const off = asr.onState(s => {
    el.classList.toggle('ready', s.phase === 'ready');
    el.classList.toggle('loading', s.phase === 'loading');
    el.classList.toggle('err', s.phase === 'error');
    el.tabIndex = s.phase === 'error' ? 0 : -1;
    const txt = s.phase === 'ready' ? '✓ 可打分' : s.phase === 'error' ? '打分失败 · 点我重试'
      : s.phase === 'loading' ? (s.total && s.loaded < s.total ? `下载打分 ${Math.round(s.loaded / s.total * 100)}%` : '准备打分…') : '';
    swap(el, esc(txt), { jump: s.phase === last });  // 百分比直接跳数，阶段变了才淡换
    last = s.phase;
    el.hidden = !txt;
  });
  el.onclick = () => asr.state.phase === 'error' && asr.load().catch(() => {});
  onLeave(off);
  return el;
}

function asrBanner() {
  const el = document.createElement('div'); el.className = 'banner'; el.setAttribute('role', 'status'); el.hidden = true;
  // 出现、收起时，下面的内容滑过去，不突然一跳
  const show = on => {
    if (el.hidden === !on) return;
    if (!el.isConnected) { el.hidden = !on; return; }
    const below = [...el.parentElement.children].slice([...el.parentElement.children].indexOf(el) + 1);
    flipY(below, () => { el.hidden = !on; });
    if (on) enter(el, { dy: -8 });
  };
  const off = asr.onState(s => {
    el.classList.toggle('err', s.phase === 'error');
    if (s.phase === 'loading') {
      el.textContent = s.total && s.loaded < s.total
        ? `第一次打分要下载约 80MB（${Math.round(s.loaded / s.total * 100)}%），建议连 Wi-Fi，下好以后不联网也能用`
        : '打分包已下好，正在启动，马上就能打分…';
    } else if (s.phase === 'error') {
      el.textContent = '打分包没下下来，请检查网络后点右上角重试（听课文、点读还能正常用）。';
    }
    show(s.phase === 'loading' || s.phase === 'error');
  });
  onLeave(off);
  return el;
}

/* ---------- 读单词：跟读 + 打分 ---------- */
// items: [{key, en, cn, pic?}]；prefix: 成绩存储前缀
export function drill(root, items, { prefix = 'r:', start = 0 } = {}) {
  let idx = Math.min(start, items.length - 1), last = null, done = false;
  let busy = false, starting = false, rec = null, mine = null, playing = null, playToken = 0, closed = false;
  const scoreKey = it => prefix + it.key;
  const idleTip = '听完原声，点红按钮跟着读';
  const $$ = s => root.querySelector(s);
  const offAsr = asr.onState(() => { if (busy && !closed) label(busyText(), true); });
  const label = (t, jump) => swap($$('#miclab'), esc(t), { jump });  // 百分比直接跳数
  const micIcon = n => swap($$('#mic .c'), icon(n), { s: 0.6 });
  const idleLabel = () => last ? '再读一遍' : '点我读';

  async function playOrig(guideAfter = false) {
    if (busy || rec || starting || closed) return;
    const it = items[idx];
    stopAll();
    const my = ++playToken;
    $$('#orig')?.classList.add('on');
    $$('#mic')?.classList.remove('guide');
    const ok = await sound.play(it.key);
    if (my !== playToken || closed) return;
    $$('#orig')?.classList.remove('on');
    if (ok && guideAfter && !last) $$('#mic')?.classList.add('guide');
  }
  async function playMine() {
    if (busy || rec || starting || closed || !mine) return;
    stopAll();
    const my = ++playToken;
    $$('#mine')?.classList.add('on');
    playing = playSamples(mine.samples, mine.rate);
    await playing.ended;
    if (my === playToken && !closed) { playing = null; $$('#mine')?.classList.remove('on'); }
  }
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
    $$('#next').onclick = () => { if (busy || rec || starting) return; idx === items.length - 1 ? finish() : go(idx + 1); };
    $$('#mic').onclick = () => rec ? rec.stop() : startRec();
  }
  function card(dir) {
    const it = items[idx];
    const slot = $$('.slot-card');
    change(slot, `<div class="card tap" title="点一下听原声">
        ${it.pic ? `<div class="pic">${picHtml(it.pic)}</div>` : ''}
        <div class="big en center-t" lang="en">${splitWords(it.en).map((w, i) => `<span class="w" style="--i:${Math.min(i, 8)}">${esc(w.show)}</span>`).join(' ')}</div>
        <div class="zh center-t">${esc(it.cn)}</div></div>`, dir);
    slot.querySelector('.card').onclick = () => playOrig(false);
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
  function go(i) {
    if (busy || rec || starting || closed) return;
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
    stopAll(); audioCtx();
    asr.load().catch(() => {});
    const it = items[idx], btn = $$('#mic');
    btn.classList.remove('guide');
    label('请爸爸妈妈点“允许”');
    let r0;
    try {
      r0 = await record({ maxSec: 3 + splitWords(it.en).length * 0.9, onLevel: v => btn.style.setProperty('--lv', 1 + v * 0.6) });
    } catch (e) {
      starting = false;
      if (closed) return;
      label(idleLabel());
      toast(micErrorMsg(e), 5000);
      return;
    }
    starting = false;
    if (closed) { r0.stop(); return; }
    rec = r0;
    btn.classList.add('rec'); micIcon('stop'); label('大声读吧');
    if (last) { last = null; root.querySelectorAll('.big .w').forEach(w => w.classList.remove('good', 'ok', 'bad')); $$('#next').classList.remove('main'); }
    result(null, '正在听…说完停一下，会自动打分');
    const r = await rec.finished; rec = null;
    if (closed) return;
    btn.classList.remove('rec'); btn.style.removeProperty('--lv');
    if (!r.heard) {
      micIcon('mic'); label(idleLabel()); result(null);
      toast('没听清，离近一点大声读吧', 3200);
      return;
    }
    mine = r; $$('#mine').disabled = false;
    busy = true; btn.classList.add('busy'); micIcon('spin'); label(busyText());
    const settle = () => { busy = false; btn.classList.remove('busy'); micIcon('mic'); };
    try {
      const res = await asr.score(await to16k(r.samples, r.rate), it.en, book.names);
      if (closed) return;
      const prev = store.best(scoreKey(it));
      last = res;
      store.record(scoreKey(it), res.score);
      sound.ding(res.score >= 60);
      settle(); label(idleLabel());
      root.querySelectorAll('.big .w').forEach((w, i) => { const l = res.words[i]?.level; if (l) w.classList.add(l); });
      result(res, '', prev != null && res.score > prev); dots();
      $$('#next').classList.toggle('main', res.score >= 60);
    } catch {
      if (closed) return;
      settle(); label(idleLabel()); result(null); toast(asrErrorMsg(), 4500);
    }
  }
  function finish() {
    stopAll(); done = true;
    const keys = items.map(scoreKey), got = keys.map(store.best).filter(v => v != null);
    const avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 0;
    const st = store.stars(keys);
    const allDone = got.length === items.length;
    change(root, `<div class="done card"><span class="st"></span><h3>${allDone ? '单词全读完啦！' : `还有 ${items.length - got.length} 个没读`}</h3>
      <div class="zh">${got.length ? `平均 ${avg} 分` : '还没开始读，点下面去试试吧'}</div>
      <div class="nav wrap-c">
        <button class="btn" id="again">${icon('redo')}从头再来</button>
        ${allDone ? '' : '<button class="btn main" id="miss">去读剩下的</button>'}
        <button class="btn ${allDone ? 'main' : ''}" id="home">回到课本</button></div></div>`, 1);
    setStars(root.querySelector('.st'), st, 'done', 0);
    $$('#again').onclick = () => go(0);
    $$('#home').onclick = () => { location.hash = document.querySelector('.bar .back').getAttribute('href'); };
    const m = $$('#miss'); if (m) m.onclick = () => go(keys.findIndex(k => store.best(k) == null));
  }
  const dispose = () => { closed = true; rec?.stop(); stopAll(); offAsr(); };
  onLeave(dispose);
  root.innerHTML = frame(); bindFrame(); card(0); playOrig(true);
  return dispose;
}

/* ---------- 页面 ---------- */
// 首页：课本封面 + 接着上次那页 + 各单元（点了翻到那个单元的第一页）
function home() {
  const keyOk = hasKey();
  const last = store.get('page', 1);
  const total = book.units.reduce((a, u) => a + store.stars(unitKeys(u)), 0);
  app.innerHTML = `<header class="hero"><div class="wrap">
      <div><h1>口语小课堂</h1><p>翻开课本，点一点就会读</p>
        <div class="bookcard"><span><b>${esc(book.book.title)}</b><span>${esc(book.book.sub)}</span></span></div>
        <span class="total">★ 已得 <span class="num" id="total"></span> / ${book.units.length * 3} 颗星</span></div>
      <a class="cover-big" href="${keyOk ? '#p' + last : '#'}">${keyOk ? '<img alt="课本封面">' : heroArt()}</a></div></header>
    <main class="wrap">
      ${keyOk ? `<div class="center" style="margin-top:22px"><a class="btn main big-btn" href="#p${last}">${icon('book')}${last > 3 ? `接着读 第 ${last - 3} 页` : '打开课本'}</a></div>` :
        `<div class="card gate"><b>请用家长发的链接打开一次</b><p class="zh">课本页面只给自己家看，用家长链接打开过一次以后，这台设备就能一直用。</p></div>`}
      <h2 class="sec">单元</h2>
      <div class="units">${book.units.map(u => `<div class="unit">
        <a class="unit-main" href="${keyOk ? '#p' + u.pages[0] : '#'}"><span class="no">${esc(u.no)}</span>
        <span class="t en" lang="en">${esc(u.title)}</span><span class="cn">${esc(u.cn)}</span></a>
        <span class="foot"><span class="pics">${(u.words || []).slice(0, 6).map(w => picHtml(w.pic)).join('')}</span><span class="us" data-u="${u.id}"></span></span>
        ${u.words?.length ? `<a class="pill btn-pill" href="#${u.id}/words">${icon('abc')} 单词游戏</a>` : ''}</div>`).join('')}</div>
      <p class="tip" style="margin-top:28px">${esc(book.book.note || '')}</p></main>`;
  // 从书里回来，新得的星星当面亮起来
  const seen = homeSeen;
  homeSeen = { total, units: Object.fromEntries(book.units.map(u => [u.id, store.stars(unitKeys(u))])) };
  countTo($('#total'), total, Math.min(total, seen?.total ?? total));
  app.querySelectorAll('.us').forEach(el => setStars(el, homeSeen.units[el.dataset.u], 'u', Math.min(homeSeen.units[el.dataset.u], seen?.units[el.dataset.u] ?? 3)));
  if (!keyOk) return;
  pageUrl(1).then(async u => { const img = app.querySelector('.cover-big img'); if (!img) return; img.src = u; await img.decode(); img.classList.add('in'); }).catch(() => {});
  // 手指按下去就先把要看的那页解开，书打开时图已经在了
  app.querySelectorAll('a[href^="#p"]').forEach(a => {
    const n = +a.getAttribute('href').slice(2);
    a.addEventListener('pointerdown', () => { [n, n + 1].forEach(p => pageUrl(p).catch(() => {})); });
    a.addEventListener('click', () => { origin = a.closest('.unit') || app.querySelector('.cover-big img'); });
  });
  [last, last + 1].forEach(p => pageUrl(p).catch(() => {}));
}
let homeSeen = null, origin = null;
const unitKeys = u => unitSpots(u).map(id => 'r:' + id);

function bar(title, sub, backTo) {
  return `<div class="bar"><div class="wrap"><a class="back" href="${backTo}" aria-label="返回">${icon('back')}</a><h2>${esc(title)}<small>${esc(sub)}</small></h2></div></div>`;
}

// 单词游戏（读记写用练），从书页或首页进入，返回回到这个单元的书页
function wordsPage(u, step) {
  app.innerHTML = `${bar('单词游戏', u.no + ' · ' + u.title, hasKey() ? '#p' + store.get('page', u.pages[0]) : '#')}<main class="wrap"><div id="v" class="vstack"></div></main>`;
  app.querySelector('.bar .wrap').append(asrPill());
  app.querySelector('main').prepend(asrBanner());
  asr.load().catch(() => {});
  wordsView($('#v'), u, step);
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
  const prev = view, from = origin?.isConnected ? origin : null;
  const src = from && from.getBoundingClientRect();
  if (prev?.kind === 'home') homeY = scrollY;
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
  if (!ghost) { enter(app.firstElementChild); return; }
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
    const tf = r && r.bottom > 0 && r.top < innerHeight && !reduced() ? between(cover, prev.api.lift) : null;
    if (tf) gone.push(animate(prev.api.lift, [{ transform: 'none' }, { transform: tf }], { t: 'move', e: 'move', fill: 'forwards' }));
    gone.push(animate(ghost, [{ opacity: 1 }, { opacity: 0 }], { t: 'move', e: 'in', fill: 'forwards' }));
    [...app.children].forEach(x => animate(x, [{ opacity: 0 }, { opacity: 1 }], { t: 'swap' }));
  } else {
    const dir = DEPTH[kind] >= DEPTH[prev.kind] ? 1 : -1;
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

// 启动：先认家庭链接里的钥匙（要在后台脚本刷新页面之前做完），再装后台脚本、打开课本
(async () => {
  const keyRes = await takeKeyFromLink();
  if ('serviceWorker' in navigator && isSecureContext) {
    // 离线缓存 + 多线程打分：第一次装好后台脚本时自动刷新一次，让跨源隔离生效
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
      if (!crossOriginIsolated && !sessionStorage.getItem('coi')) { sessionStorage.setItem('coi', '1'); location.reload(); }
    }).catch(() => {});
  }
  try { await loadBook(); } catch {
    app.innerHTML = `<div class="empty"><p>课本打不开，请检查网络后重试</p><button class="btn main" id="reload">${icon('redo')}重新打开</button></div>`;
    $('#reload').onclick = () => location.reload();
    return;
  }
  // 页面已经开着时再点家庭链接，只是地址 # 后面变了、页面不会重新加载：这里也要认钥匙
  addEventListener('hashchange', async () => {
    if (location.hash.startsWith('#k=')) {
      const r = await takeKeyFromLink();
      toast(r ? '课本已经装好，以后直接打开就能用' : '这个链接打不开课本，请让家长重新发一次', 4500);
    }
    route();
  });
  route();
  if (keyRes === false) toast('这个链接打不开课本，请让家长重新发一次', 5000);
  if (keyRes === true) toast('课本已经装好，以后直接打开就能用', 4000);
})();
