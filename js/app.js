// 页面：首页（课本封面、单元）→ 电子课本（js/reader.js：点读、听整页、跟读打分、表演）；单词游戏（js/words.js）
import { loadBook, book, unitById, unitLines, unitSpots, lineKey, cast, wordKey, exKey, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import * as asr from './asr.js';
import { record, to16k, playSamples, audioCtx } from './rec.js';
import { words as splitWords } from './scorer.js';
import { wordsView } from './words.js';
import { reader } from './reader.js';
import { hasKey, takeKeyFromLink, pageUrl } from './pages.js';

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
  check: '<path d="M5 13l4 4L19 7"/>',
  del: '<path d="M21 6H9l-6 6 6 6h12a1 1 0 001-1V7a1 1 0 00-1-1z"/><path d="M12 10l4 4M16 10l-4 4"/>',
  card: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 10h8M8 14h5"/>',
  pencil: '<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13 7l4 4"/>',
};
export const icon = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
export function toast(msg, ms = 2600) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), ms);
}
export const starsHtml = n => `<span class="stars" aria-label="${n} 颗星">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;
export const levelOf = s => s >= 85 ? 'good' : s >= 60 ? 'ok' : 'bad';
export const starsOf = s => s >= 85 ? 3 : s >= 65 ? 2 : s >= 40 ? 1 : 0;
export const PRAISE = {
  3: ['太棒啦，读得真准！', '读得真好听！', '太厉害了，拿满三颗星！', '发音真清楚，点赞！'],
  2: ['读得不错，加油！', '很棒，再读一遍能拿三颗星！', '差一点点就满星啦！'],
  1: ['已经读出来啦，跟着原声再试一次！', '加油，再听一遍原声会更准！', '快读对啦，再来一遍吧！'],
  0: ['没关系，先听一遍原声再跟着读', '慢慢来，点左边喇叭再听一次', '别着急，听完原声我们再来'],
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
    : '这次没打上分，请检查网络后再读一次';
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
  const off = asr.onState(s => {
    el.classList.toggle('ready', s.phase === 'ready');
    el.classList.toggle('loading', s.phase === 'loading');
    el.classList.toggle('err', s.phase === 'error');
    el.tabIndex = s.phase === 'error' ? 0 : -1;
    el.textContent = s.phase === 'ready' ? '✓ 可打分' : s.phase === 'error' ? '打分失败 · 点我重试'
      : s.phase === 'loading' ? (s.total && s.loaded < s.total ? `下载打分 ${Math.round(s.loaded / s.total * 100)}%` : '准备打分…') : '';
    el.hidden = !el.textContent;
  });
  el.onclick = () => asr.state.phase === 'error' && asr.load().catch(() => {});
  onLeave(off);
  return el;
}

function asrBanner() {
  const el = document.createElement('div'); el.className = 'banner'; el.setAttribute('role', 'status');
  const off = asr.onState(s => {
    el.classList.toggle('err', s.phase === 'error');
    if (s.phase === 'loading') {
      el.hidden = false;
      el.textContent = s.total && s.loaded < s.total
        ? `第一次打分要下载约 80MB（${Math.round(s.loaded / s.total * 100)}%），建议连 Wi-Fi，下好以后不联网也能用`
        : '打分包已下好，正在启动，马上就能打分…';
    } else if (s.phase === 'error') {
      el.hidden = false;
      el.textContent = '打分包没下下来，请检查网络后点右上角重试（听课文、点读还能正常用）。';
    } else {
      el.hidden = true;
    }
  });
  onLeave(off);
  return el;
}

/* ---------- 跟读 + 打分（读课文、背课文、读单词共用） ---------- */
// items: [{key, en, cn, who?, lesson?, pic?}]；mode: read | recite | word；prefix: 成绩存储前缀
export function drill(root, items, { mode = 'read', prefix = 'r:', start = 0 } = {}) {
  let idx = Math.min(start, items.length - 1), mask = store.get('mask', 'hint'), last = null;
  let busy = false, starting = false, rec = null, mine = null, playing = null, playToken = 0, closed = false;
  const scoreKey = it => prefix + it.key;
  const unitLabel = mode === 'word' ? '个' : '句';
  const idleTip = () => mode === 'recite' ? '看中文试着背，忘了点左边听原声' : '听完原声，点红按钮跟着读';
  const busyText = () => {
    const s = asr.state;
    if (s.phase === 'ready') return '打分中…';
    return s.total && s.loaded < s.total ? `下载打分 ${Math.round(s.loaded / s.total * 100)}%` : '准备打分…';
  };
  const offAsr = asr.onState(() => {
    if (!busy || closed) return;
    const lab = root.querySelector('#miclab');
    if (lab) lab.textContent = busyText();
  });
  function maskWord(w, i) {
    if (mode !== 'recite' || last) return esc(w.show);
    if (mask === 'hint') return `<span class="hint">${esc(w.show[0])}${'_'.repeat(Math.max(1, w.show.replace(/[^A-Za-z']/g, '').length - 1))}${esc(w.show.replace(/^.*?([,.!?]*)$/, '$1'))}</span>`;
    return `<span class="hide">${esc(w.show)}</span>`;
  }
  async function playOrig(guideAfter = false) {
    if (busy || rec || starting || closed) return;
    const it = items[idx];
    stopAll();
    const my = ++playToken;
    const origBtn = root.querySelector('#orig'), micBtn = root.querySelector('#mic');
    origBtn?.classList.add('on');
    micBtn?.classList.remove('guide');
    const ok = await sound.play(it.key);
    if (my !== playToken || closed) return;
    origBtn?.classList.remove('on');
    if (ok && guideAfter && (!last || last.key !== it.key)) micBtn?.classList.add('guide');
  }
  async function playMine() {
    if (busy || rec || starting || closed || !mine || mine.key !== items[idx].key) return;
    stopAll();
    const my = ++playToken;
    const mineBtn = root.querySelector('#mine');
    mineBtn?.classList.add('on');
    playing = playSamples(mine.samples, mine.rate);
    await playing.ended;
    if (my === playToken && !closed) { playing = null; mineBtn?.classList.remove('on'); }
  }
  function render({ autoPlay = false } = {}) {
    if (closed) return;
    const it = items[idx], ws = splitWords(it.en);
    const res = last && last.key === it.key ? last.r : null;
    const canTapCard = mode !== 'recite';
    root.innerHTML = `
      ${mode === 'recite' ? `<div class="center"><div class="seg" role="group" aria-label="提示多少">
        <button data-mask="hint" class="${mask === 'hint' ? 'on' : ''}">看开头字母</button>
        <button data-mask="none" class="${mask === 'none' ? 'on' : ''}">全部遮住</button></div></div>` : ''}
      <div class="card ${canTapCard ? 'tap' : ''}" id="card" ${canTapCard ? 'title="点一下听原声"' : ''}>
        ${it.who ? `<div class="who">${avatar(it.who)}<span><span class="lesson">${esc(it.lesson || '')}</span><br>${esc(cast(it.who).label || it.who)}</span></div>` : ''}
        ${it.pic ? `<div class="pic">${picHtml(it.pic)}</div>` : ''}
        <div class="big en" id="sent" lang="en" ${it.pic ? 'style="text-align:center"' : ''}>${ws.map((w, i) => `<span class="w ${res ? res.words[i]?.level || '' : ''}">${res ? esc(w.show) : maskWord(w, i)}</span>`).join(' ')}</div>
        <div class="zh" ${it.pic ? 'style="text-align:center"' : ''}>${esc(it.cn)}</div>
      </div>
      <div class="ctrl">
        <button class="sbtn" id="orig"><span class="c">${icon('speaker')}</span>听原声</button>
        <button class="mic" id="mic"><span class="ring"></span><span class="c">${icon('mic')}</span><span id="miclab">${res ? '再读一遍' : '点我读'}</span></button>
        <button class="sbtn" id="mine" ${mine && mine.key === it.key ? '' : 'disabled'}><span class="c">${icon('ear')}</span>听我读的</button>
      </div>
      <div class="result" id="res" aria-live="polite">${res ? resultHtml(res) : `<div class="tip">${idleTip()}</div>`}</div>
      <div class="nav">
        <button class="btn" id="prev" ${idx ? '' : 'disabled'}>${icon('back')}上一${unitLabel}</button>
        <span class="pill">${idx + 1} / ${items.length}</span>
        <button class="btn ${res && res.score >= 60 ? 'main' : ''}" id="next">${idx === items.length - 1 ? '完成' : '下一' + unitLabel}${icon('next')}</button>
      </div>
      <div class="dots">${items.map((x, i) => { const b = store.best(scoreKey(x)); return `<button class="dot ${i === idx ? 'cur' : ''} ${b == null ? '' : levelOf(b)}" data-go="${i}" aria-label="第 ${i + 1} ${unitLabel}${b == null ? '' : '，最好 ' + b + ' 分'}">${i + 1}</button>`; }).join('')}</div>`;
    root.querySelectorAll('[data-mask]').forEach(b => b.onclick = () => { if (busy || rec || starting) return; mask = b.dataset.mask; store.set('mask', mask); render(); });
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    if (canTapCard) root.querySelector('#card').onclick = () => playOrig(false);
    root.querySelector('#orig').onclick = () => playOrig(false);
    root.querySelector('#mine').onclick = () => playMine();
    root.querySelector('#prev').onclick = () => go(idx - 1);
    root.querySelector('#next').onclick = () => { if (busy || rec || starting) return; idx === items.length - 1 ? finish() : go(idx + 1); };
    root.querySelector('#mic').onclick = () => rec ? rec.stop() : startRec();
    if (autoPlay && !res) playOrig(true);
  }
  function resultHtml(r) {
    const s = starsOf(r.score);
    const hasOk = r.words?.some(w => w.level === 'ok');
    const hasBad = r.words?.some(w => w.level === 'bad');
    const colorTip = hasOk && hasBad ? '橙色和红色的词，点左边再听听'
      : hasBad ? '红色的词没读准，点左边再听听'
      : hasOk ? '橙色的词还可以更准，点左边再听听' : '';
    return `<div class="score ${levelOf(r.score)}">${r.score}<small>分</small></div>${starsHtml(s)}<div class="praise">${esc(pick(PRAISE[s]))}</div>
      ${colorTip ? `<div class="hint-row">${colorTip}</div>` : ''}
      ${r.heard && (s < 3 || colorTip) ? `<div class="heard en">听起来像：${esc(r.heard)}</div>` : ''}`;
  }
  function stopAll() {
    playToken++;
    sound.stop();
    playing?.stop(); playing = null;
    root.querySelector('#orig')?.classList.remove('on');
    root.querySelector('#mine')?.classList.remove('on');
  }
  function go(i) { if (busy || rec || starting) return; stopAll(); idx = Math.max(0, Math.min(items.length - 1, i)); last = null; render({ autoPlay: mode !== 'recite' }); }
  async function startRec() {
    if (busy || starting || rec || closed) return;
    starting = true;
    stopAll(); audioCtx();
    asr.load().catch(() => {});
    const it = items[idx], btn = root.querySelector('#mic'), lab = root.querySelector('#miclab'), resEl = root.querySelector('#res');
    btn.classList.remove('guide');
    lab.textContent = '请允许录音…';
    try {
      rec = await record({ maxSec: 3 + splitWords(it.en).length * 0.9, onLevel: v => btn.style.setProperty('--lv', 1 + v * 0.6) });
    } catch (e) {
      starting = false; rec = null;
      if (!closed) lab.textContent = last && last.key === it.key ? '再读一遍' : '点我读';
      toast(micErrorMsg(e), 5000);
      return;
    }
    starting = false;
    if (closed) { rec.stop(); rec = null; return; }
    btn.classList.add('rec'); btn.querySelector('.c').innerHTML = icon('stop'); lab.textContent = '大声读吧';
    if (resEl && (!last || last.key !== it.key)) resEl.innerHTML = '<div class="tip">正在听…说完停一下，会自动打分</div>';
    const r = await rec.finished; rec = null;
    if (closed) return;
    btn.classList.remove('rec'); btn.style.removeProperty('--lv');
    if (!r.heard) {
      btn.querySelector('.c').innerHTML = icon('mic');
      lab.textContent = last && last.key === it.key ? '再读一遍' : '点我读';
      if (resEl && (!last || last.key !== it.key)) resEl.innerHTML = `<div class="tip">${idleTip()}</div>`;
      toast('没听清，离近一点大声读吧', 3200);
      return;
    }
    mine = { key: it.key, samples: r.samples, rate: r.rate };
    const mineBtn = root.querySelector('#mine'); if (mineBtn) mineBtn.disabled = false;
    busy = true; btn.classList.add('busy'); btn.querySelector('.c').innerHTML = icon('spin');
    lab.textContent = busyText();
    try {
      const res = await asr.score(await to16k(r.samples, r.rate), it.en, book.names);
      if (closed) return;
      const prev = store.best(scoreKey(it));
      last = { key: it.key, r: res };
      store.record(scoreKey(it), res.score);
      sound.ding(res.score >= 60);
      busy = false; render();
      if (prev != null && res.score > prev) toast('进步啦！刷新最高分');
    } catch {
      if (closed) return;
      busy = false; render(); toast(asrErrorMsg(), 4500);
    }
  }
  function finish() {
    stopAll();
    const keys = items.map(scoreKey), got = keys.map(store.best).filter(v => v != null);
    const avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 0;
    const st = store.stars(keys);
    const act = mode === 'recite' ? '背' : '读';
    const doneTitle = mode === 'recite' ? '这一组全背完啦！' : mode === 'word' ? '单词全读完啦！' : '课文全读完啦！';
    const allDone = got.length === items.length;
    root.innerHTML = `<div class="done card">${starsHtml(st)}<h3>${allDone ? doneTitle : `还有 ${items.length - got.length} ${unitLabel}没${act}`}</h3>
      <div class="zh">${got.length ? `平均 ${avg} 分` : `还没开始${act}，点下面去试试吧`}</div>
      <div class="nav" style="gap:12px;flex-wrap:wrap;justify-content:center">
        <button class="btn" id="again">${icon('redo')}从头再来</button>
        ${allDone ? '' : `<button class="btn main" id="miss">去${act}剩下的</button>`}
        <button class="btn ${allDone ? 'main' : ''}" id="home">回到单元</button></div></div>`;
    root.querySelector('#again').onclick = () => go(0);
    root.querySelector('#home').onclick = () => history.back();
    const m = root.querySelector('#miss'); if (m) m.onclick = () => go(keys.findIndex(k => store.best(k) == null));
  }
  const dispose = () => { closed = true; rec?.stop(); stopAll(); offAsr(); };
  onLeave(dispose);
  render({ autoPlay: mode !== 'recite' });
  return dispose;
}

/* ---------- 页面 ---------- */
// 首页：课本封面 + 接着上次那页 + 各单元（点了翻到那个单元的第一页）
async function home() {
  const keyOk = hasKey();
  const last = store.get('page', 1);
  const total = book.units.reduce((a, u) => a + store.stars(unitKeys(u)), 0);
  app.innerHTML = `<header class="hero"><div class="wrap">
      <div><h1>口语小课堂</h1><p>翻开课本，点一点就会读</p>
        <div class="bookcard"><span><b>${esc(book.book.title)}</b><span>${esc(book.book.sub)}</span></span></div>
        <span class="total">★ 已得 ${total} / ${book.units.length * 3} 颗星</span></div>
      <a class="cover-big" href="${keyOk ? '#p' + last : '#'}">${keyOk ? '<img alt="课本封面">' : heroArt()}</a></div></header>
    <main class="wrap">
      ${keyOk ? `<div class="center" style="margin-top:22px"><a class="btn main big-btn" href="#p${last}">${icon('book')}${last > 3 ? `接着读 第 ${last - 3} 页` : '打开课本'}</a></div>` :
        `<div class="card gate"><b>请用家长发的链接打开一次</b><p class="zh">课本页面只给自己家看，用家长链接打开过一次以后，这台设备就能一直用。</p></div>`}
      <h2 class="sec">单元</h2>
      <div class="units">${book.units.map(u => `<div class="unit">
        <a class="unit-main" href="${keyOk ? '#p' + u.pages[0] : '#'}"><span class="no">${esc(u.no)}</span>
        <span class="t en" lang="en">${esc(u.title)}</span><span class="cn">${esc(u.cn)}</span></a>
        <span class="foot"><span class="pics">${(u.words || []).slice(0, 6).map(w => picHtml(w.pic)).join('')}</span>${starsHtml(store.stars(unitKeys(u)))}</span>
        ${u.words?.length ? `<a class="pill btn-pill" href="#${u.id}/words">${icon('abc')} 单词游戏</a>` : ''}</div>`).join('')}</div>
      <p class="tip" style="margin-top:28px">${esc(book.book.note || '')}</p></main>`;
  if (keyOk) pageUrl(1).then(u => { const img = app.querySelector('.cover-big img'); if (img) img.src = u; }).catch(() => {});
}
const unitKeys = u => unitSpots(u).map(id => 'r:' + id);

function bar(title, sub, backTo) {
  return `<div class="bar"><div class="wrap"><a class="back" href="${backTo}" aria-label="返回">${icon('back')}</a><h2>${esc(title)}<small>${esc(sub)}</small></h2></div></div>`;
}

// 单词游戏（读记写用练），从书页或首页进入，返回回到这个单元的书页
function wordsPage(u, step) {
  app.innerHTML = `${bar('单词游戏', u.no + ' · ' + u.title, hasKey() ? '#p' + store.get('page', u.pages[0]) : '#')}<main class="wrap"><div id="v" class="stage"></div></main>`;
  app.querySelector('.bar .wrap').append(asrPill());
  app.querySelector('main').prepend(asrBanner());
  asr.load().catch(() => {});
  wordsView($('#v'), u, step);
}

function route() {
  leave();
  document.body.classList.remove('reading');
  const h = location.hash.slice(1);
  const pm = h.match(/^p(\d+)$/);
  if (pm && hasKey()) { document.body.classList.add('reading'); reader(app, +pm[1]); window.scrollTo(0, 0); return; }
  const [uid, f, arg] = h.split('/');
  const u = uid && unitById(uid);
  if (u && f === 'words' && u.words?.length) wordsPage(u, arg); else home();
  window.scrollTo(0, 0);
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
