// 页面：首页（单元列表）→ 单元 → 听课文 / 跟读打分 / 背课文 / 课本点读 / 分角色配音 / 学单词
import { loadBook, book, unitById, unitLines, cast, wordKey, exKey } from './data.js';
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
};
export const icon = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
export function toast(msg, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), ms);
}
export const starsHtml = n => `<span class="stars" aria-label="${n} 颗星">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;
const levelOf = s => s >= 85 ? 'good' : s >= 60 ? 'ok' : 'bad';
const starsOf = s => s >= 85 ? 3 : s >= 65 ? 2 : s >= 40 ? 1 : 0;
const PRAISE = { 3: ['太棒了！', '读得真好！', 'Excellent!', '完美！'], 2: ['很不错！', '再大声一点会更好', 'Good job!'], 1: ['有进步，再试一次吧', '跟着原声再读一遍'], 0: ['再听一遍原声，我们再来', '没关系，再试一次'] };
const pick = a => a[Math.floor(Math.random() * a.length)];
export function avatar(who) {
  const c = cast(who);
  return `<span class="ava" style="background:${c.color}" aria-hidden="true">${esc(c.icon)}</span>`;
}

let cleanup = [];
export function onLeave(f) { cleanup.push(f); }
function leave() { sound.stop(); cleanup.forEach(f => { try { f(); } catch {} }); cleanup = []; }

/* ---------- 打分老师状态 ---------- */
function asrPill() {
  const el = document.createElement('span'); el.className = 'pill';
  const off = asr.onState(s => {
    el.classList.toggle('ready', s.phase === 'ready');
    el.textContent = s.phase === 'ready' ? '打分老师已就位' : s.phase === 'error' ? '打分老师没准备好，点我重试'
      : s.phase === 'loading' ? (s.total && s.loaded < s.total ? `打分老师下载中 ${Math.round(s.loaded / s.total * 100)}%` : '打分老师准备中…') : '';
    el.hidden = !el.textContent;
  });
  el.hidden = false;
  el.onclick = () => asr.state.phase === 'error' && asr.load().catch(() => {});
  onLeave(off);
  return el;
}

/* ---------- 跟读 + 打分（读课文、背课文、读单词共用） ---------- */
// items: [{key, en, cn, who?, lesson?, pic?}]；mode: read | recite | word；prefix: 成绩存储前缀
export function drill(root, items, { mode = 'read', prefix = 'r:', start = 0 } = {}) {
  let idx = Math.min(start, items.length - 1), mask = store.get('mask', 'hint'), last = null, busy = false, rec = null, mine = null, playing = null;
  const scoreKey = it => prefix + it.key;
  function maskWord(w, i) {
    if (mode !== 'recite' || last) return esc(w.show);
    if (mask === 'hint') return `<span class="hint">${esc(w.show[0])}${'_'.repeat(Math.max(1, w.show.replace(/[^A-Za-z']/g, '').length - 1))}${esc(w.show.replace(/^.*?([,.!?]*)$/, '$1'))}</span>`;
    return `<span class="hide">${esc(w.show)}</span>`;
  }
  function render() {
    const it = items[idx], ws = splitWords(it.en);
    const res = last && last.key === it.key ? last.r : null;
    root.innerHTML = `
      ${mode === 'recite' ? `<div class="center"><div class="seg" role="group" aria-label="提示多少">
        <button data-mask="hint" class="${mask === 'hint' ? 'on' : ''}">看首字母</button>
        <button data-mask="none" class="${mask === 'none' ? 'on' : ''}">全部遮住</button></div></div>` : ''}
      <div class="card">
        ${it.who ? `<div class="who">${avatar(it.who)}<span><span class="lesson">${esc(it.lesson || '')}</span><br>${esc(it.who)}</span></div>` : ''}
        ${it.pic ? `<div class="pic">${esc(it.pic)}</div>` : ''}
        <div class="big en" id="sent" lang="en" ${it.pic ? 'style="text-align:center"' : ''}>${ws.map((w, i) => `<span class="w ${res ? res.words[i]?.level || '' : ''}">${res ? esc(w.show) : maskWord(w, i)}</span>`).join(' ')}</div>
        <div class="zh" ${it.pic ? 'style="text-align:center"' : ''}>${esc(it.cn)}</div>
      </div>
      <div class="ctrl">
        <button class="sbtn" id="orig"><span class="c">${icon('speaker')}</span>听原声</button>
        <button class="mic" id="mic"><span class="ring"></span><span class="c">${icon('mic')}</span><span id="miclab">点我开始读</span></button>
        <button class="sbtn" id="mine" ${mine && mine.key === it.key ? '' : 'disabled'}><span class="c">${icon('ear')}</span>听我读的</button>
      </div>
      <div class="result" id="res" aria-live="polite">${res ? resultHtml(res) : `<div class="tip">${mode === 'recite' ? '先自己想一想，背不出来就点“听原声”' : '先听原声，再点红色按钮跟着读'}</div>`}</div>
      <div class="nav">
        <button class="btn" id="prev" ${idx ? '' : 'disabled'}>${icon('back')}上一${mode === 'word' ? '个' : '句'}</button>
        <span class="pill">${idx + 1} / ${items.length}</span>
        <button class="btn ${res ? 'main' : ''}" id="next">${idx === items.length - 1 ? '完成' : '下一' + (mode === 'word' ? '个' : '句')}${icon('next')}</button>
      </div>
      <div class="dots">${items.map((x, i) => { const b = store.best(scoreKey(x)); return `<button class="dot ${i === idx ? 'cur' : ''} ${b == null ? '' : levelOf(b)}" data-go="${i}" aria-label="第 ${i + 1} ${mode === 'word' ? '个' : '句'}${b == null ? '' : '，最好 ' + b + ' 分'}">${i + 1}</button>`; }).join('')}</div>`;
    root.querySelectorAll('[data-mask]').forEach(b => b.onclick = () => { mask = b.dataset.mask; store.set('mask', mask); render(); });
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    $('#orig').onclick = () => { stopAll(); sound.play(it.key); };
    $('#mine').onclick = () => { stopAll(); if (mine) playing = playSamples(mine.samples, mine.rate); };
    $('#prev').onclick = () => go(idx - 1);
    $('#next').onclick = () => idx === items.length - 1 ? finish() : go(idx + 1);
    $('#mic').onclick = () => rec ? rec.stop() : startRec();
  }
  function resultHtml(r) {
    const s = starsOf(r.score);
    return `<div class="score ${levelOf(r.score)}">${r.score}</div>${starsHtml(s)}<div class="praise">${esc(pick(PRAISE[s]))}</div>
      ${r.heard ? `<div class="heard en">我听到：${esc(r.heard)}</div>` : ''}`;
  }
  function stopAll() { sound.stop(); playing?.stop(); playing = null; }
  function go(i) { if (busy || rec) return; stopAll(); idx = Math.max(0, Math.min(items.length - 1, i)); last = null; render(); }
  async function startRec() {
    if (busy) return;
    stopAll(); audioCtx();
    asr.load().catch(() => {});
    const it = items[idx], btn = $('#mic'), lab = $('#miclab');
    try {
      rec = await record({ maxSec: 3 + splitWords(it.en).length * 0.9, onLevel: v => btn.style.setProperty('--lv', 1 + v * 0.6) });
    } catch (e) {
      rec = null;
      toast(e.message === 'nomic' ? '这个浏览器不能录音，请用 Chrome 或 Safari 打开' : '需要允许使用麦克风：点地址栏左边的图标，把麦克风打开');
      return;
    }
    btn.classList.add('rec'); btn.querySelector('.c').innerHTML = icon('stop'); lab.textContent = '读完会自动停';
    const r = await rec.finished; rec = null;
    btn.classList.remove('rec'); btn.style.removeProperty('--lv');
    if (!r.heard) { btn.querySelector('.c').innerHTML = icon('mic'); lab.textContent = '点我开始读'; toast('没听到声音，大声一点再试试'); return; }
    mine = { key: it.key, samples: r.samples, rate: r.rate };
    $('#mine').disabled = false;
    busy = true; btn.classList.add('busy'); btn.querySelector('.c').innerHTML = icon('spin');
    lab.textContent = asr.state.phase === 'ready' ? '打分中…' : '打分老师准备中…';
    try {
      const res = await asr.score(await to16k(r.samples, r.rate), it.en);
      last = { key: it.key, r: res };
      const better = store.record(scoreKey(it), res.score);
      sound.ding(res.score >= 60);
      busy = false; render();
      if (better && res.score >= 85) toast('新纪录！');
    } catch (e) {
      busy = false; render(); toast('打分没成功：' + e.message);
    }
  }
  function finish() {
    const keys = items.map(scoreKey), got = keys.map(store.best).filter(v => v != null);
    const avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 0;
    const st = store.stars(keys);
    root.innerHTML = `<div class="done card">${starsHtml(st)}<h3>${got.length === items.length ? '这一组全读完啦！' : `还有 ${items.length - got.length} ${mode === 'word' ? '个' : '句'}没读`}</h3>
      <div class="zh">平均 ${avg} 分</div>
      <div class="nav" style="gap:12px;flex-wrap:wrap;justify-content:center">
        <button class="btn" id="again">${icon('redo')}从头再来</button>
        ${got.length < items.length ? `<button class="btn main" id="miss">去读没读的</button>` : ''}
        <button class="btn main" id="home">回到单元</button></div></div>`;
    $('#again').onclick = () => go(0);
    $('#home').onclick = () => history.back();
    const m = $('#miss'); if (m) m.onclick = () => go(keys.findIndex(k => store.best(k) == null));
  }
  onLeave(() => { rec?.stop(); stopAll(); });
  render();
}

/* ---------- 听课文 / 点读 / 分角色：对话列表 ---------- */
function bubbles(u, { me } = {}) {
  return u.lessons.map(les => `<div class="lesson-h en">${esc(les.title)}</div>` + les.lines.map((ln, i) => {
    const key = `${les.id}-${i}`, b = store.best('o:' + key);
    return `<button class="bub ${me && ln.who === me ? 'me' : ''}" data-key="${key}">${avatar(ln.who)}
      <span class="body"><span class="e en" lang="en">${esc(ln.en)}</span><br><span class="c">${esc(ln.cn)}</span>${b != null && me ? `<div class="sc" style="color:var(--${levelOf(b)})">${b} 分</div>` : ''}</span></button>`;
  }).join('')).join('');
}

function listenView(root, u, { touch }) {
  let cn = store.get('cn', true), slow = false, looping = false, run = 0;
  root.innerHTML = `<div class="talk ${cn ? '' : 'hidecn'}" id="talk">${bubbles(u)}</div>
    ${touch ? `<div class="sec">本单元单词 <span class="pill">点一下听读音</span></div><div class="wgrid">${(u.words || []).map(w => `<button class="wcard" data-w="${esc(wordKey(w))}"><span class="p">${esc(w.pic)}</span><span class="e en">${esc(w.en)}</span><span class="c">${esc(w.cn)}</span></button>`).join('')}</div><div style="height:90px"></div>` : ''}
    <div class="tools">
      ${touch ? '' : `<button class="btn main" id="all">${icon('play')}从头播放</button>`}
      <button class="btn ${slow ? 'main' : ''}" id="slow">${icon('slow')}慢速</button>
      ${touch ? '' : `<button class="btn" id="loop">${icon('loop')}循环</button>`}
      <button class="btn" id="cn">${cn ? '隐藏中文' : '显示中文'}</button>
    </div>`;
  const talk = $('#talk'), all = [...root.querySelectorAll('.bub')];
  const mark = el => { all.forEach(b => b.classList.toggle('now', b === el)); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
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
  function setAll(on) { const b = $('#all'); if (b) b.innerHTML = on ? icon('pause') + '暂停' : icon('play') + '从头播放'; }
  all.forEach((b, i) => b.onclick = () => {
    if (touch) { run++; mark(b); sound.play(b.dataset.key).then(ok => ok && b.classList.remove('now')); }
    else playFrom(i);
  });
  root.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { run++; mark(null); sound.play(b.dataset.w); });
  const allBtn = $('#all');
  if (allBtn) allBtn.onclick = () => { if (allBtn.textContent.includes('暂停')) { run++; sound.stop(); setAll(false); } else playFrom(0); };
  $('#slow').onclick = e => { slow = !slow; sound.setRate(slow ? 0.75 : 1); e.currentTarget.classList.toggle('main', slow); };
  const lp = $('#loop'); if (lp) lp.onclick = () => { looping = !looping; lp.classList.toggle('main', looping); };
  $('#cn').onclick = e => { cn = !cn; store.set('cn', cn); talk.classList.toggle('hidecn', !cn); e.currentTarget.textContent = cn ? '隐藏中文' : '显示中文'; };
  onLeave(() => { run++; sound.setRate(1); });
}

function roleView(root, u) {
  // 能演的角色：课文里说话的人（旁白、合唱不算）
  const people = [...new Set(u.lessons.flatMap(l => l.lines.map(x => x.who)))].filter(w => w && !cast(w).narrator);
  let me = store.get('role:' + u.id, null);
  if (!me || !people.includes(me)) {
    root.innerHTML = `<div class="card" style="text-align:center"><h3 style="margin-top:0">你想演谁？</h3><p class="zh">选一个角色，轮到你的时候点红色按钮读，别人的台词会自动播放。</p>
      <div class="wgrid">${people.map(p => `<button class="wcard" data-p="${esc(p)}">${avatar(p).replace('class="ava"', 'class="ava" style="width:64px;height:64px;font-size:36px;background:' + cast(p).color + '"')}<span class="e en">${esc(p)}</span></button>`).join('')}</div></div>`;
    root.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { store.set('role:' + u.id, b.dataset.p); roleView(root, u); });
    return;
  }
  const takes = {}; let run = 0, rec = null;
  root.innerHTML = `<div class="center" style="margin-bottom:10px"><span class="pill">你演 <b class="en">${esc(me)}</b></span>&nbsp;<button class="pill" id="chg">换角色</button></div>
    <div class="talk" id="talk">${bubbles(u, { me })}</div><div style="height:90px"></div>
    <div class="tools"><button class="btn main" id="go">${icon('play')}开始配音</button><button class="btn" id="replay" disabled>${icon('ear')}听完整配音</button></div>`;
  $('#chg').onclick = () => { store.set('role:' + u.id, null); run++; roleView(root, u); };
  const all = [...root.querySelectorAll('.bub')];
  const lines = unitLines(u);
  const mark = el => { all.forEach(b => b.classList.toggle('now', b === el)); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  async function go() {
    const my = ++run; $('#go').innerHTML = icon('pause') + '停下';
    for (let j = 0; j < lines.length && my === run; j++) {
      const ln = lines[j], el = all[j]; mark(el);
      if (ln.who !== me) { if (!await sound.play(ln.key)) return; await new Promise(r => setTimeout(r, 400)); continue; }
      const body = el.querySelector('.body');
      let sc = body.querySelector('.sc'); if (!sc) { sc = document.createElement('div'); sc.className = 'sc'; body.append(sc); }
      sc.style.color = 'var(--coral)'; sc.textContent = '轮到你了，读吧！（读完会自动停）';
      sound.ding(true); await new Promise(r => setTimeout(r, 450));
      try { rec = await record({ maxSec: 3 + splitWords(ln.en).length * 0.9 }); } catch { toast('需要允许使用麦克风'); break; }
      const r = await rec.finished; rec = null;
      if (my !== run) return;
      if (!r.heard) { sc.textContent = '没听到，再来一次'; j--; continue; }
      takes[ln.key] = r; $('#replay').disabled = false;
      sc.textContent = '打分中…';
      asr.score(await to16k(r.samples, r.rate), ln.en).then(res => {
        store.record('o:' + ln.key, res.score);
        sc.style.color = `var(--${levelOf(res.score)})`; sc.textContent = `${res.score} 分`;
      }).catch(() => { sc.textContent = ''; });
    }
    if (my === run) { mark(null); $('#go').innerHTML = icon('redo') + '再演一遍'; toast('演完啦！点“听完整配音”听听自己的表演'); }
  }
  async function replay() {
    const my = ++run;
    for (let j = 0; j < lines.length && my === run; j++) {
      const ln = lines[j]; mark(all[j]);
      if (ln.who === me && takes[ln.key]) { const p = playSamples(takes[ln.key].samples, takes[ln.key].rate); onLeave(p.stop); await p.ended; }
      else if (!await sound.play(ln.key)) return;
      await new Promise(r => setTimeout(r, 300));
    }
    if (my === run) mark(null);
  }
  $('#go').onclick = () => { if ($('#go').textContent.includes('停下')) { run++; rec?.stop(); sound.stop(); mark(null); $('#go').innerHTML = icon('play') + '开始配音'; } else { asr.load().catch(() => {}); go(); } };
  $('#replay').onclick = replay;
  onLeave(() => { run++; rec?.stop(); });
}

/* ---------- 页面 ---------- */
const FEATS = [
  { id: 'listen', name: '听课文', sub: '原声磨耳朵，一句一句跟着听', bg: '#ff8a3d', ic: 'speaker' },
  { id: 'read', name: '读课文', sub: '跟读录音，逐词打分', bg: '#7c5cff', ic: 'mic', tag: '打分' },
  { id: 'recite', name: '背课文', sub: '遮住句子，看中文背出来', bg: '#16a34a', ic: 'redo', tag: '打分' },
  { id: 'touch', name: '课本点读', sub: '哪里不会点哪里', bg: '#2f80ff', ic: 'book' },
  { id: 'role', name: '分角色配音', sub: '你演一个角色，和课文人物对话', bg: '#e8467c', ic: 'chat' },
  { id: 'words', name: '学单词', sub: '读、记、写、用、练 五步记单词', bg: '#f0a400', ic: 'abc' },
];
const unitKeys = u => unitLines(u).map(l => 'r:' + l.key);

function home() {
  const total = book.units.reduce((a, u) => a + store.stars(unitKeys(u)), 0);
  app.innerHTML = `<header class="hero"><div class="wrap">
      <div><h1>口语小课堂</h1><p>跟着课本学英语：听一听，读一读，背一背</p>
        <div class="bookcard"><span class="cover">English<br>1A</span><span><b>${esc(book.book.title)}</b><span>${esc(book.book.sub)}</span></span></div>
        <span class="total">★ ${total} / ${book.units.length * 3}</span></div>
      ${heroArt()}</div></header>
    <main class="wrap"><h2 class="sec">选一个单元</h2>
      <div class="units">${book.units.map(u => `<button class="unit" data-u="${u.id}"><span class="no">${esc(u.no)}</span>
        <span class="t en" lang="en">${esc(u.title)}</span><span class="cn">${esc(u.cn)}</span>
        <span class="foot"><span class="pics">${(u.words || []).slice(0, 6).map(w => esc(w.pic)).join('')}</span>${starsHtml(store.stars(unitKeys(u)))}</span></button>`).join('')}</div>
      <p class="tip" style="margin-top:28px">${esc(book.book.note || '')}</p></main>`;
  app.querySelectorAll('[data-u]').forEach(b => b.onclick = () => (location.hash = b.dataset.u));
}

function unitPage(u) {
  const n = unitLines(u).length;
  app.innerHTML = `${bar(u.no + ' · ' + u.title, u.cn, '#')}<main class="wrap">
    <div class="feats">${FEATS.map(f => `<button class="feat" data-f="${f.id}"><span class="ic" style="background:${f.bg}">${icon(f.ic)}</span>
      <span><b>${f.name}${f.tag ? `<span class="tag">${f.tag}</span>` : ''}</b><span>${f.sub}</span></span><span class="go">${icon('next')}</span></button>`).join('')}</div>
    <p class="tip" style="margin-top:20px">本单元 ${n} 句课文 · ${(u.words || []).length} 个单词 · 跟读 ${starsHtml(store.stars(unitKeys(u)))}</p></main>`;
  app.querySelector('.bar .wrap').append(asrPill());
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
  if (['read', 'recite', 'role'].includes(f)) { app.querySelector('.bar .wrap').append(asrPill()); asr.load().catch(() => {}); }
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

loadBook().then(() => { addEventListener('hashchange', route); route(); }).catch(e => { app.innerHTML = `<p class="empty">课本没加载出来：${esc(e.message)}，请刷新试试</p>`; });
// 离线缓存 + 多线程打分：第一次装好后台脚本时自动刷新一次，让跨源隔离生效
if ('serviceWorker' in navigator && isSecureContext) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!crossOriginIsolated && !sessionStorage.getItem('coi')) {
      sessionStorage.setItem('coi', '1'); location.reload();
    }
  }).catch(() => {});
}
