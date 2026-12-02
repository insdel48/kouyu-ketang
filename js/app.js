// 页面：首页（单元列表）→ 单元 → 听课文 / 跟读打分 / 背课文 / 课本点读 / 分角色配音 / 学单词
import { loadBook, book, unitById, unitLines, lineKey, cast, wordKey, exKey, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import * as asr from './asr.js';
import { record, to16k, playSamples, audioCtx } from './rec.js';
import { words as splitWords } from './scorer.js';
import { wordsView } from './words.js';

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
const levelOf = s => s >= 85 ? 'good' : s >= 60 ? 'ok' : 'bad';
const starsOf = s => s >= 85 ? 3 : s >= 65 ? 2 : s >= 40 ? 1 : 0;
const PRAISE = {
  3: ['太棒啦，读得真准！', '读得真好听！', '太厉害了，拿满三颗星！', '发音真清楚，点赞！'],
  2: ['读得不错，加油！', '很棒，再读一遍能拿三颗星！', '差一点点就满星啦！'],
  1: ['已经读出来啦，跟着原声再试一次！', '加油，再听一遍原声会更准！', '快读对啦，再来一遍吧！'],
  0: ['没关系，先听一遍原声再跟着读', '慢慢来，点左边喇叭再听一次', '别着急，听完原声我们再来'],
};
const pick = a => a[Math.floor(Math.random() * a.length)];
function micErrorMsg(e) {
  if (e?.message === 'nomic') {
    return /MicroMessenger/i.test(navigator.userAgent)
      ? '微信里没法录音，请点右上角菜单，选“在浏览器打开”'
      : '当前浏览器没法录音，请换系统自带浏览器或 Chrome 打开';
  }
  if (e?.name === 'NotFoundError') return '没找到麦克风，请检查平板或耳机有没有接好';
  return '还没开麦克风权限：点网址最左边的图标，允许用麦克风后再试';
}
function asrErrorMsg() {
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
        ? `第一次打分要下载约 100MB（${Math.round(s.loaded / s.total * 100)}%），建议连 Wi-Fi，下好以后不联网也能用`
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

/* ---------- 听课文 / 点读 / 分角色：对话列表 ---------- */
function bubbles(u, { me, lessons = u.lessons } = {}) {
  return lessons.map(les => `<div class="lesson-h en">${esc(les.title)}</div>` + les.lines.map((ln, i) => {
    const key = `${les.id}-${i}`, b = store.best('o:' + key);
    return `<button class="bub ${me && ln.who === me ? 'me' : ''}" data-key="${key}">${avatar(ln.who)}
      <span class="body"><span class="txt"><span class="e en" lang="en">${esc(ln.en)}</span><br><span class="c">${esc(ln.cn)}</span>${b != null && me ? `<div class="sc" style="color:var(--${levelOf(b)})">${b} 分</div>` : ''}</span><span class="play-ic">${icon('speaker')}</span></span></button>`;
  }).join('')).join('');
}

function listenView(root, u, { touch }) {
  let cn = store.get('cn', true), slow = false, looping = false, playing = false, run = 0;
  const hasWords = !!(u.words && u.words.length);
  const topTip = touch ? (hasWords ? '点哪句读哪句，下面还能点单词' : '点哪句话，就读哪句话') : '点任意一句，从这句开始播';
  root.innerHTML = `<p class="tip" style="margin:0">${topTip}</p>
    <div class="talk ${cn ? '' : 'hidecn'}" id="talk">${bubbles(u)}</div>
    ${touch && hasWords ? `<div class="sec">本单元单词 <span class="pill">点一下听读音</span></div><div class="wgrid">${u.words.map(w => `<button class="wcard" data-w="${esc(wordKey(w))}"><span class="p">${picHtml(w.pic)}</span><span class="e en">${esc(w.en)}</span><span class="c">${esc(w.cn)}</span></button>`).join('')}</div><div style="height:90px"></div>` : ''}
    <div class="tools">
      ${touch ? '' : `<button class="btn main" id="all">${icon('play')}全部播放</button>`}
      <button class="btn ${slow ? 'main' : ''}" id="slow" aria-pressed="false">${icon('slow')}慢速</button>
      ${touch ? '' : `<button class="btn" id="loop" aria-pressed="false">${icon('loop')}重复播</button>`}
      <button class="btn" id="cn" aria-pressed="${!cn}">${cn ? '不看中文' : '看中文'}</button>
    </div>`;
  const talk = root.querySelector('#talk'), all = [...root.querySelectorAll('.bub')], wcards = [...root.querySelectorAll('[data-w]')];
  const clearWords = () => wcards.forEach(x => x.classList.remove('sel'));
  const mark = el => { clearWords(); all.forEach(b => b.classList.toggle('now', b === el)); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  async function playFrom(i) {
    const my = ++run; setAll(true);
    do {
      for (let j = i; j < all.length && my === run; j++) {
        mark(all[j]);
        if (!await sound.play(all[j].dataset.key) || my !== run) return;
        await new Promise(r => setTimeout(r, 500 / (slow ? 0.8 : 1)));
      }
      i = 0;
    } while (looping && my === run);
    if (my === run) { mark(null); setAll(false); }
  }
  function setAll(on) { playing = on; const b = root.querySelector('#all'); if (b) b.innerHTML = on ? icon('stop') + '停止' : icon('play') + '全部播放'; }
  all.forEach((b, i) => b.onclick = () => {
    if (touch) { run++; mark(b); sound.play(b.dataset.key).then(ok => ok && b.classList.remove('now')); }
    else playFrom(i);
  });
  wcards.forEach(b => b.onclick = () => {
    run++; mark(null); b.classList.add('sel');
    sound.play(b.dataset.w).then(ok => ok && b.classList.remove('sel'));
  });
  const allBtn = root.querySelector('#all');
  if (allBtn) allBtn.onclick = () => { if (playing) { run++; sound.stop(); mark(null); setAll(false); } else playFrom(0); };
  root.querySelector('#slow').onclick = e => { slow = !slow; sound.setRate(slow ? 0.75 : 1); e.currentTarget.classList.toggle('main', slow); e.currentTarget.setAttribute('aria-pressed', String(slow)); };
  const lp = root.querySelector('#loop'); if (lp) lp.onclick = () => { looping = !looping; lp.classList.toggle('main', looping); lp.setAttribute('aria-pressed', String(looping)); };
  root.querySelector('#cn').onclick = e => { cn = !cn; store.set('cn', cn); talk.classList.toggle('hidecn', !cn); e.currentTarget.textContent = cn ? '不看中文' : '看中文'; e.currentTarget.setAttribute('aria-pressed', String(!cn)); };
  onLeave(() => { run++; sound.setRate(1); });
}

function roleView(root, u) {
  // 能演的段落：有两个以上角色对话的（故事、游戏），旁白、合唱不算角色
  const speakers = les => [...new Set(les.lines.map(x => x.who))].filter(w => w && !cast(w).narrator);
  const dialogs = u.lessons.filter(les => speakers(les).length >= 2);
  if (!dialogs.length) {
    root.innerHTML = '<p class="empty">这个单元没有对话，去听课文或读课文吧</p>';
    return;
  }
  const big = p => avatar(p).replace('class="ava"', 'class="ava" style="width:64px;height:64px;font-size:36px;background:' + cast(p).color + '"');
  let les = dialogs.find(l => l.id === store.get('rolelesson:' + u.id)) || (dialogs.length === 1 ? dialogs[0] : null);
  if (!les) {
    root.innerHTML = `<div class="card" style="text-align:center"><h3 style="margin-top:0">演哪一段？</h3>
      <div class="feats">${dialogs.map(l => `<button class="feat" data-l="${l.id}"><span><b class="en">${esc(l.title)}</b><span class="avs">${speakers(l).map(avatar).join('')}</span></span><span class="go">${icon('next')}</span></button>`).join('')}</div></div>`;
    root.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { store.set('rolelesson:' + u.id, b.dataset.l); roleView(root, u); });
    return;
  }
  const people = speakers(les);
  const back = () => { store.set('rolelesson:' + u.id, null); roleView(root, u); };
  let me = store.get('role:' + les.id, null);
  if (!me || !people.includes(me)) {
    root.innerHTML = `<div class="card" style="text-align:center"><h3 style="margin-top:0">${esc(les.title)}：你想演谁？</h3><p class="zh">别人的话会自动放，听到“叮”一声就轮到你读！</p>
      <div class="wgrid">${people.map(p => `<button class="wcard" data-p="${esc(p)}">${big(p)}<span class="e en">${esc(p)}</span></button>`).join('')}</div>
      ${dialogs.length > 1 ? `<p><button class="btn" id="other">换一段</button></p>` : ''}</div>`;
    root.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { store.set('role:' + les.id, b.dataset.p); roleView(root, u); });
    const o = root.querySelector('#other'); if (o) o.onclick = back;
    return;
  }
  const takes = {}; let run = 0, rec = null, playing = null, state = 'idle', hasTake = false, finishedOnce = false;
  root.innerHTML = `<div class="center"><span class="pill"><span class="en">${esc(les.title)}</span> · 你演 <b class="en">${esc(me)}</b></span><button class="pill btn-pill" id="chg">换角色</button>${dialogs.length > 1 ? '<button class="pill btn-pill" id="chl">换一段</button>' : ''}</div>
    <p class="tip" id="rtip" style="margin:0">点气泡可以先听原声，准备好点下面“开始配音”</p>
    <div class="talk" id="talk">${bubbles(u, { me, lessons: [les] })}</div><div style="height:90px"></div>
    <div class="tools"><button class="btn main" id="go">${icon('play')}开始配音</button><button class="btn" id="replay" disabled>${icon('ear')}听完整配音</button></div>`;
  const all = [...root.querySelectorAll('.bub')];
  const lines = les.lines.map((ln, i) => ({ ...ln, key: lineKey(les, i) }));
  const goBtn = root.querySelector('#go'), repBtn = root.querySelector('#replay'), rtip = root.querySelector('#rtip');
  const mark = el => { all.forEach(b => b.classList.toggle('now', b === el)); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  function updateBtns() {
    if (state === 'acting') {
      goBtn.innerHTML = icon('stop') + '停下';
      goBtn.classList.add('main');
      repBtn.disabled = true;
      repBtn.classList.remove('main');
      repBtn.innerHTML = icon('ear') + '听完整配音';
      rtip.textContent = '听到“叮”一声就轮到你读，说完会自动停';
    } else if (state === 'replaying') {
      goBtn.innerHTML = (finishedOnce ? icon('redo') + '再演一遍' : icon('play') + '开始配音');
      goBtn.classList.remove('main');
      repBtn.disabled = false;
      repBtn.classList.add('main');
      repBtn.innerHTML = icon('stop') + '停止播放';
      rtip.textContent = '正在播放完整配音…';
    } else {
      goBtn.innerHTML = (finishedOnce ? icon('redo') + '再演一遍' : icon('play') + '开始配音');
      goBtn.classList.add('main');
      repBtn.disabled = !hasTake;
      repBtn.classList.remove('main');
      repBtn.innerHTML = icon('ear') + '听完整配音';
      rtip.textContent = hasTake ? '点“听完整配音”听听自己的表演，也可以再演一遍' : '点气泡可以先听原声，准备好点下面“开始配音”';
    }
  }
  function stopPlay() {
    run++;
    rec?.stop(); rec = null;
    sound.stop();
    playing?.stop(); playing = null;
    state = 'idle';
    mark(null);
    all.forEach(b => b.classList.remove('rec'));
    updateBtns();
  }
  root.querySelector('#chg').onclick = () => { stopPlay(); store.set('role:' + les.id, null); roleView(root, u); };
  const chl = root.querySelector('#chl'); if (chl) chl.onclick = () => { stopPlay(); back(); };
  all.forEach((b, i) => b.onclick = () => {
    if (state !== 'idle') return;
    const my = ++run;
    mark(b);
    sound.play(lines[i].key).then(ok => { if (ok && my === run) b.classList.remove('now'); });
  });
  async function go() {
    stopPlay();
    const my = ++run; state = 'acting'; updateBtns();
    for (let j = 0; j < lines.length && my === run; j++) {
      const ln = lines[j], el = all[j]; mark(el);
      if (ln.who !== me) { if (!await sound.play(ln.key) || my !== run) return; await new Promise(r => setTimeout(r, 400)); continue; }
      const txt = el.querySelector('.txt');
      let sc = txt.querySelector('.sc'); if (!sc) { sc = document.createElement('div'); sc.className = 'sc'; txt.append(sc); }
      const restoreSc = () => {
        const b = store.best('o:' + ln.key);
        if (b != null) { sc.style.color = `var(--${levelOf(b)})`; sc.textContent = `${b} 分`; }
        else sc.remove();
      };
      el.classList.add('rec');
      sc.style.color = 'var(--coral)'; sc.textContent = '轮到你了，大声读！（说完自动停）';
      sound.ding(true); await new Promise(r => setTimeout(r, 450));
      if (my !== run) { restoreSc(); return; }
      try { rec = await record({ maxSec: 3 + splitWords(ln.en).length * 0.9 }); } catch (e) { restoreSc(); toast(micErrorMsg(e), 5000); stopPlay(); return; }
      const r = await rec.finished; rec = null;
      el.classList.remove('rec');
      if (my !== run) { restoreSc(); return; }
      if (!r.heard) {
        sc.style.color = 'var(--coral)'; sc.textContent = '没听清，离近一点再来一次';
        await new Promise(r => setTimeout(r, 900));
        if (my !== run) { restoreSc(); return; }
        j--; continue;
      }
      takes[ln.key] = r; hasTake = true;
      sc.style.color = 'var(--mute)';
      sc.textContent = asr.state.phase === 'ready' ? '打分中…' : '已录好，等打分包下好…';
      const pcm = await to16k(r.samples, r.rate);
      if (my !== run) return;
      asr.score(pcm, ln.en, book.names).then(res => {
        store.record('o:' + ln.key, res.score);
        sc.style.color = `var(--${levelOf(res.score)})`; sc.textContent = `${res.score} 分`;
      }).catch(() => { sc.style.color = 'var(--mute)'; sc.textContent = '已录好'; });
    }
    if (my === run) {
      finishedOnce = true; state = 'idle'; mark(null); updateBtns();
      if (hasTake) toast('配音完成啦！点“听完整配音”听听自己', 3500);
    }
  }
  async function replay() {
    stopPlay();
    const my = ++run; state = 'replaying'; updateBtns();
    for (let j = 0; j < lines.length && my === run; j++) {
      const ln = lines[j]; mark(all[j]);
      if (ln.who === me && takes[ln.key]) {
        playing = playSamples(takes[ln.key].samples, takes[ln.key].rate);
        await playing.ended; playing = null;
      } else if (!await sound.play(ln.key)) return;
      if (my !== run) return;
      await new Promise(r => setTimeout(r, 300));
    }
    if (my === run) { state = 'idle'; mark(null); updateBtns(); }
  }
  goBtn.onclick = () => { if (state === 'acting') stopPlay(); else { asr.load().catch(() => {}); go(); } };
  repBtn.onclick = () => { if (state === 'replaying') stopPlay(); else replay(); };
  onLeave(stopPlay);
}

/* ---------- 页面 ---------- */
const FEATS = [
  { id: 'listen', name: '听课文', sub: '连续播原声，先听熟课文', bg: '#ff8a3d', ic: 'speaker' },
  { id: 'read', name: '读课文', sub: '听一句读一句，马上打分', bg: '#7c5cff', ic: 'mic', tag: '打分' },
  { id: 'recite', name: '背课文', sub: '遮住英文，看中文背出来', bg: '#16a34a', ic: 'eyeOff', tag: '打分' },
  { id: 'touch', name: '课本点读', sub: '点哪句读哪句，单词也能点', bg: '#2f80ff', ic: 'book' },
  { id: 'role', name: '分角色配音', sub: '选一个角色，轮流对话配音', bg: '#e8467c', ic: 'chat' },
  { id: 'words', name: '学单词', sub: '读、记、写、用、练 五步记单词', bg: '#f0a400', ic: 'abc' },
];
const unitKeys = u => unitLines(u).map(l => 'r:' + l.key);

function home() {
  const total = book.units.reduce((a, u) => a + store.stars(unitKeys(u)), 0);
  app.innerHTML = `<header class="hero"><div class="wrap">
      <div><h1>口语小课堂</h1><p>听一听，读一读，跟着课本练口语</p>
        <div class="bookcard"><span class="cover">English<br>1A</span><span><b>${esc(book.book.title)}</b><span>${esc(book.book.sub)}</span></span></div>
        <span class="total">★ 已得 ${total} / ${book.units.length * 3} 颗星</span></div>
      ${heroArt()}</div></header>
    <main class="wrap"><h2 class="sec">选一个单元</h2>
      <div class="units">${book.units.map(u => `<button class="unit" data-u="${u.id}"><span class="no">${esc(u.no)}</span>
        <span class="t en" lang="en">${esc(u.title)}</span><span class="cn">${esc(u.cn)}</span>
        <span class="foot"><span class="pics">${(u.words || []).slice(0, 6).map(w => picHtml(w.pic)).join('')}</span>${starsHtml(store.stars(unitKeys(u)))}</span></button>`).join('')}</div>
      <p class="tip" style="margin-top:28px">${esc(book.book.note || '')}</p></main>`;
  app.querySelectorAll('[data-u]').forEach(b => b.onclick = () => (location.hash = b.dataset.u));
}

function unitPage(u) {
  const n = unitLines(u).length, wn = (u.words || []).length;
  app.innerHTML = `${bar(u.no + ' · ' + u.title, u.cn, '#')}<main class="wrap">
    <div class="feats">${FEATS.filter(f => f.id !== 'words' || wn).map(f => `<button class="feat" data-f="${f.id}"><span class="ic" style="background:${f.bg}">${icon(f.ic)}</span>
      <span><b>${f.name}${f.tag ? `<span class="tag">${f.tag}</span>` : ''}</b><span>${f.sub}</span></span><span class="go">${icon('next')}</span></button>`).join('')}</div>
    <p class="tip" style="margin-top:20px">共 ${n} 句课文${wn ? ` · ${wn} 个单词` : ''} · 读课文 ${starsHtml(store.stars(unitKeys(u)))}</p></main>`;
  app.querySelector('.bar .wrap').append(asrPill());
  app.querySelector('main').prepend(asrBanner());
  asr.load().catch(() => {});
  app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => (location.hash = `${u.id}/${b.dataset.f}`));
}

function bar(title, sub, backTo) {
  return `<div class="bar"><div class="wrap"><a class="back" href="${backTo}" aria-label="返回">${icon('back')}</a><h2>${esc(title)}<small>${esc(sub)}</small></h2></div></div>`;
}

function featPage(u, f, arg) {
  const F = FEATS.find(x => x.id === f);
  if (!F) return unitPage(u);
  app.innerHTML = `${bar(F.name, u.no + ' · ' + u.title, '#' + u.id)}<main class="wrap"><div id="v" class="stage"></div></main>`;
  const v = $('#v');
  if (['read', 'recite', 'role', 'words'].includes(f)) {
    app.querySelector('.bar .wrap').append(asrPill());
    app.querySelector('main').prepend(asrBanner());
    asr.load().catch(() => {});
  }
  if (f === 'listen') listenView(v, u, { touch: false });
  else if (f === 'touch') listenView(v, u, { touch: true });
  else if (f === 'role') roleView(v, u);
  else if (f === 'words') wordsView(v, u, arg);
  else drill(v, unitLines(u).map(l => ({ ...l, lesson: l.les.title })), { mode: f, prefix: f === 'read' ? 'r:' : 'c:' });
}

function route() {
  leave();
  const [uid, f, arg] = location.hash.slice(1).split('/');
  const u = uid && unitById(uid);
  if (!u) home(); else if (!f) unitPage(u); else featPage(u, f, arg);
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

loadBook().then(() => { addEventListener('hashchange', route); route(); }).catch(() => {
  app.innerHTML = `<div class="empty"><p>课本打不开，请检查网络后重试</p><button class="btn main" id="reload">${icon('redo')}重新打开</button></div>`;
  $('#reload').onclick = () => location.reload();
});
// 离线缓存 + 多线程打分：第一次装好后台脚本时自动刷新一次，让跨源隔离生效
if ('serviceWorker' in navigator && isSecureContext) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!crossOriginIsolated && !sessionStorage.getItem('coi')) {
      sessionStorage.setItem('coi', '1'); location.reload();
    }
  }).catch(() => {});
}
