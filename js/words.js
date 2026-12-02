// 学单词五步：读（跟读打分）记（翻卡片）写（拼字母）用（填进句子）练（听音选图）
import { book, wordKey, exKey, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import { change, swap, fly, stopFly, flyRect, shake, enter, slideThumb, animate, finished, ms } from './motion.js';
import { asrBanner, drill, esc, icon, setStars, toast, onLeave } from './app.js';
import * as asr from './asr.js';

const STEPS = [
  ['read', '读', 'mic'],
  ['remember', '记', 'card'],
  ['write', '写', 'pencil'],
  ['use', '用', 'chat'],
  ['test', '练', 'ear'],
];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const wait = ms => new Promise(r => setTimeout(r, ms));

// 每个单元每一步做到哪儿了：换去别的步骤、回课本看一眼，回来接着做
const kept = new Map();
export const wordsKept = () => kept.size > 0;
export function wordsView(root, u, step, leaveTo, leaveLabel) {
  const ws = u.words || [];
  if (!ws.length) { root.innerHTML = '<p class="empty">这个单元还没有单词练习</p>'; return; }
  // 其他单元的词，凑选项用
  const others = book.units.flatMap(x => x.words || []).filter(w => !ws.includes(w));
  let stepRun = 0, stepDispose = null, shownStep = null;

  root.innerHTML = `<div class="center"><div class="seg" role="tablist">${STEPS.map(([id, n, ic]) =>
    `<button role="tab" aria-selected="false" data-s="${id}">${icon(ic)}${n}</button>`).join('')}</div></div><div id="ws" class="vstack"></div>`;
  const tabs = [...root.querySelectorAll('[data-s]')];
  const box = root.querySelector('#ws');

  function openStep(next) {
    const was = STEPS.findIndex(s => s[0] === shownStep);
    step = STEPS.some(s => s[0] === next) ? next : store.get('wstep:' + u.id, 'read');
    store.set('wstep:' + u.id, step);
    stepRun++;
    stepDispose?.(); stepDispose = null;
    sound.stop();
    tabs.forEach(b => {
      const on = b.dataset.s === step;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    slideThumb(root.querySelector('.seg'));
    const my = stepRun;
    const alive = () => my === stepRun && box.isConnected;
    // 每一步画在自己的一层里；换一步时旧的整层退场，从所点那一步的方向来
    const pane = document.createElement('div'); pane.className = 'pane vstack';
    const dir = was < 0 ? 0 : Math.sign(STEPS.findIndex(s => s[0] === step) - was);
    change(box, pane, dir);
    shownStep = step;
    const key = u.id + '/' + step;
    const at = STEPS.findIndex(s => s[0] === step), nx = STEPS[at + 1];
    const ctx = {
      alive,
      saved: kept.get(key), save: v => kept.set(key, v), clear: () => kept.delete(key),
      // 做完一步，主按钮直接去下一步；最后一步做完就回去
      onNext: nx ? { label: '下一步：' + nx[1], go: () => goStep(nx[0]) } : { label: leaveLabel, go: leaveTo },
    };
    stepDispose = ({ read, remember, write, use, test })[step](pane, ws, others, u, ctx) || null;
  }
  function goStep(id) {
    history.replaceState(null, '', `#${u.id}/words/${id}`);
    openStep(id);
  }

  tabs.forEach(b => b.onclick = () => { if (b.dataset.s !== shownStep) goStep(b.dataset.s); });
  onLeave(() => { stepRun++; stepDispose?.(); stepDispose = null; });
  openStep(step);
}

function read(box, ws, others, u, ctx) {
  // 打分包只有这一步要用：到这一步才准备、才提示
  asr.load().catch(() => {});
  const inner = document.createElement('div'); box.append(inner);
  const offBanner = asrBanner(box);
  const off = drill(inner, ws.map(w => ({ key: wordKey(w), en: w.en, cn: w.cn, pic: w.pic })), { start: ctx.saved || 0, onIndex: i => i ? ctx.save(i) : ctx.clear(), onNext: ctx.onNext });
  return () => { off(); offBanner(); };
}

// 每一题的外壳：题目在 .q 里左右换，进度只换字
const qShell = box => { change(box, '<div class="q vstack"></div><p class="tip count"></p>', -1); return { q: box.querySelector('.q'), count: t => swap(box.querySelector('.count'), t) }; };

function remember(box, ws, others, u, ctx) {
  let q = ctx.saved || shuffle(ws), busy = false, sh;
  function over() {
    change(box, `<div class="done card"><span class="st"></span><h3>全部记住啦！</h3>${doneNav(ctx)}</div>`, 1);
    ctx.clear();
    setStars(box.querySelector('.st'), 3, 'done', 0);
    bindDone(box, ctx, () => { q = shuffle(ws); start(); });
  }
  function start() { sh = qShell(box); show(0); }
  function show(dir) {
    if (!q.length) return over();
    busy = false; if (q.length < ws.length) ctx.save(q);
    const w = q[0];
    let back = false;
    change(sh.q, `<div class="flip" id="fc" role="button" tabindex="0" aria-label="翻开卡片"><div class="flip-in">
        <div class="card face front"><div class="pic">${picHtml(w.pic)}</div><div class="zh ask">${esc(w.cn)}</div><div class="tip">英语怎么说？点卡片翻开</div></div>
        <div class="card face rear" aria-hidden="true"><div class="pic">${picHtml(w.pic)}</div><div class="big en" lang="en">${esc(w.en)}</div><div class="zh">${esc(w.cn)}</div><div class="tip">${icon('speaker')} 点卡片再听一遍</div></div></div></div>
      <div class="nav two-up"><button class="btn" id="no" hidden>${icon('redo')}还不熟</button><button class="btn main" id="yes" hidden>${icon('check')}记住了</button></div>`, dir);
    sh.count(`还剩 ${q.length} 张`);
    const $ = s => sh.q.querySelector(s), fc = $('#fc');
    const speak = async () => { const t = fc.querySelector('.rear .tip'); t.classList.add('on'); await sound.play(wordKey(w)); t.classList.remove('on'); };
    const say = () => sound.playing(wordKey(w)) ? sound.stop() : speak();
    const open = () => {
      if (back || busy) return;
      back = true; fc.classList.add('turned'); fc.setAttribute('aria-label', '再听一遍读音');
      fc.querySelector('.rear').removeAttribute('aria-hidden'); fc.querySelector('.front').setAttribute('aria-hidden', 'true');
      [$('#no'), $('#yes')].forEach(b => { b.hidden = false; enter(b, { dy: 6, delay: ms('press') }); });  // 翻过来了再出来
      speak();
    };
    fc.onclick = () => back ? say() : open();
    fc.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fc.click(); } };
    // 记住了：往前翻走；还不熟：缩回去，放到这叠卡片的最后
    $('#yes').onclick = () => { if (busy) return; busy = true; sound.stop(); q.shift(); show(1); };
    $('#no').onclick = async () => {
      if (busy) return; busy = true; sound.stop();
      await finished(animate(fc, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-18px) scale(.9)' }], { t: 'swap', e: 'in', fill: 'forwards' }));
      if (!ctx.alive()) return;
      fc.style.opacity = 0;
      q.push(q.shift()); show(1);
    };
  }
  start();
}

function write(box, ws, others, u, ctx) {
  const { alive } = ctx;
  let { i = 0, right = 0 } = ctx.saved || {}, sh;
  function start() { sh = qShell(box); show(0); }
  function show(dir = 1) {
    if (!alive()) return;
    if (i) ctx.save({ i, right });
    if (i >= ws.length) return done(box, right, ws.length, 'w:' + u.id, ctx, () => { i = 0; right = 0; start(); });
    const w = ws[i], target = w.en.toLowerCase(), letters = [...target].filter(c => /[a-z]/.test(c));
    const extra = shuffle([...'abcdefghijklmnopqrstuvwxyz'].filter(c => !letters.includes(c))).slice(0, letters.length > 6 ? 1 : 2);
    const keys = shuffle([...letters, ...extra].map((c, k) => ({ c, k })));
    let typed = [], locked = false, sayTok = 0;
    change(sh.q, `<div class="card center-t"><div class="pic">${picHtml(w.pic)}</div><div class="zh">${esc(w.cn)}</div>
        <div class="slots en" lang="en">${[...target].map(c => /[a-z]/.test(c) ? '<span class="slot"><b></b></span>' : `<span class="slot gap">${c === ' ' ? '' : esc(c)}</span>`).join('')}</div>
        <button class="sbtn mid" id="say"><span class="c">${icon('speaker')}</span>听原声</button></div>
        <p class="tip flat">按顺序点字母，拼出这个词</p>
        <div class="keys en">${keys.map(x => `<button class="key" data-k="${x.k}"><b>${esc(x.c)}</b></button>`).join('')}</div>
        <div class="nav two-up"><button class="btn" id="del">${icon('del')}删一个</button><button class="btn" id="skip">看怎么拼</button><button class="btn main" id="more" hidden>下一个${icon('next')}</button></div>`, dir);
    sh.count(`${i + 1} / ${ws.length}`);
    const pane = sh.q, $ = s => pane.querySelector(s), slots = [...pane.querySelectorAll('.slot:not(.gap)')];
    const keyEl = x => pane.querySelector(`[data-k="${x.k}"]`);
    async function say() {
      const tok = ++sayTok, btn = $('#say');
      btn.classList.add('on');
      await sound.play(wordKey(w));
      if (tok === sayTok) btn.classList.remove('on');
    }
    const state = () => {
      keys.forEach(x => { keyEl(x).disabled = locked || typed.includes(x); });
      $('#del').disabled = !typed.length || locked; $('#skip').disabled = locked; cursor();
    };
    const cursor = () => slots.forEach((s, n) => s.classList.toggle('cur', !locked && n === typed.length));
    const verdict = v => slots.forEach(s => { s.classList.toggle('good', v === 'good'); s.classList.toggle('bad', v === 'bad'); });
    const put = (n, c) => { stopFly(slots[n].firstChild); slots[n].firstChild.textContent = c; return slots[n].firstChild; };
    // 删掉、拼错：字母飞回下面的键上，键自己不动
    function unput() {
      const n = typed.length - 1, x = typed.pop(), b = slots[n].firstChild, r = flyRect(b), size = parseFloat(getComputedStyle(b).fontSize);
      stopFly(b); b.textContent = ''; state();
      fly(r, keyEl(x).firstChild, size);
    }
    $('#say').onclick = () => $('#say').classList.contains('on') ? sound.stop() : say();
    $('#del').onclick = () => { if (!locked && typed.length) unput(); };
    const next = async t => { await wait(t); if (alive()) { i++; show(); } };
    // 看怎么拼：拼好、读一遍就停着，看够了自己点“下一个”
    $('#skip').onclick = async () => {
      if (locked) return;
      locked = true; state(); ctx.save({ i: i + 1, right });
      letters.forEach((c, n) => { const same = typed[n]?.c === c, b = put(n, c); if (!same) enter(b, { dy: 8, delay: n * ms('step') }); });
      verdict('good');
      $('#del').hidden = $('#skip').hidden = true; $('#more').hidden = false; enter($('#more'), { dy: 6 });
      $('#more').onclick = () => { $('#more').onclick = null; sound.stop(); i++; show(); };
      say();
    };
    keys.forEach(x => keyEl(x).onclick = async () => {
      if (locked || typed.includes(x) || typed.length >= letters.length) return;
      const kb = keyEl(x).firstChild, r = kb.getBoundingClientRect();
      const b = put(typed.length, x.c);
      typed.push(x);
      const full = typed.length === letters.length;
      if (full) locked = true;
      state();
      const flown = fly(r, b, parseFloat(getComputedStyle(kb).fontSize));
      if (!full) return;
      const ok = typed.map(t => t.c).join('') === letters.join('');
      if (ok) { right++; ctx.save({ i: i + 1, right }); store.record('w:' + wordKey(w), 100); }
      await flown; if (!alive()) return;
      verdict(ok ? 'good' : 'bad'); sound.ding(ok);
      if (ok) {
        slots.forEach((s, n) => animate(s.firstChild, [{ transform: 'none' }, { transform: 'translateY(-6px)' }, { transform: 'none' }], { t: 'move', delay: n * ms('step') }));
        await wait(500); if (!alive()) return;
        await say(); if (!alive()) return;
        next(400);
      } else {
        // 前面拼对的留着，只把从第一个错的开始退回去
        const good = typed.findIndex((t, n) => t.c !== letters[n]);
        verdict(); slots.forEach((s, n) => s.classList.add(n < good ? 'good' : 'bad'));
        toast(good ? '后面几个不太对，听一听，再拼' : '拼错啦，听一听，再拼一次');
        slots.slice(good).forEach(s => shake(s)); say();
        await wait(900); if (!alive()) return;
        verdict(); locked = false;
        while (typed.length > good) unput();
      }
    });
    state(); say();
  }
  start();
}

function use(box, ws, others, u, ctx) {
  const { alive } = ctx;
  let qs = ctx.saved?.qs || shuffle(ws.filter(w => w.ex && new RegExp(`\\b${w.en}\\b`, 'i').test(w.ex)));
  if (!qs.length) { box.innerHTML = '<p class="empty">这个单元还没有句子填空练习</p>'; return; }
  let { i = 0, right = 0 } = ctx.saved || {}, miss = false, sh;
  function start() { sh = qShell(box); show(0); }
  function show(dir = 1) {
    if (!alive()) return;
    if (i) ctx.save({ qs, i, right });
    if (i >= qs.length) return done(box, right, qs.length, 'u:' + u.id, ctx, () => { i = 0; right = 0; qs = shuffle(qs); start(); });
    const w = qs[i], re = new RegExp(`\\b${w.en}\\b`, 'i');
    const pool = [...ws, ...others].filter(x => x !== w && x.en.toLowerCase() !== w.en.toLowerCase());
    const opts = (qs.opts ??= {})[i] ??= shuffle([w, ...shuffle(pool).slice(0, 2)]);  // 换去别处再回来，还是这几个选项
    const parts = w.ex.split(re);
    let locked = false;
    change(sh.q, `<div class="card center-t"><div class="pic">${picHtml(w.pic)}</div><div class="big en" lang="en">${esc(parts[0])}<span class="blank"><b class="wait" aria-hidden="true">${esc(w.ex.match(re)[0])}</b></span>${esc(parts[1] || '')}</div><div class="zh">${esc(w.exCn || '')}</div></div>
      <p class="tip">选一个词，填进句子里</p>
      <div class="wgrid tri">${opts.map((o, k) => `<button class="wcard text" data-o="${k}"><span class="e en">${esc(o.en)}</span></button>`).join('')}</div>`, dir);
    sh.count(`${i + 1} / ${qs.length}`);
    const pane = sh.q;
    pane.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
      if (locked) return;
      const o = opts[+b.dataset.o];
      if (o !== w) { miss = true; b.classList.add('wrong'); b.disabled = true; shake(b); sound.ding(false); return; }
      locked = true;
      b.classList.add('right'); sound.ding(true);
      const bl = pane.querySelector('.blank b');
      bl.classList.remove('wait'); bl.removeAttribute('aria-hidden'); bl.parentElement.classList.add('good');
      fly(b.querySelector('.e').getBoundingClientRect(), bl, parseFloat(getComputedStyle(b.querySelector('.e')).fontSize));
      if (!miss) right++;
      ctx.save({ qs, i: i + 1, right });
      miss = false;
      await sound.play(exKey(w)); if (!alive()) return;
      await wait(500); if (!alive()) return;
      i++; show();
    });
  }
  start();
}

function test(box, ws, others, u, ctx) {
  const { alive } = ctx;
  let qs = ctx.saved?.qs || shuffle(ws).slice(0, 10);
  // 再来一遍：上一轮没考到的先考
  const redo = () => { const rest = shuffle(ws.filter(w => !qs.includes(w))); return shuffle([...rest, ...shuffle(qs)].slice(0, 10)); };
  let { i = 0, right = 0 } = ctx.saved || {}, sh;
  function start() { sh = qShell(box); show(0); }
  function show(dir = 1) {
    if (!alive()) return;
    if (i) ctx.save({ qs, i, right });
    if (i >= qs.length) return done(box, right, qs.length, 't:' + u.id, ctx, () => { i = 0; right = 0; qs = redo(); start(); });
    const w = qs[i];
    const pool = shuffle([...ws, ...others].filter(x => x !== w && x.pic !== w.pic));
    const opts = (qs.opts ??= {})[i] ??= shuffle([w, ...pool.slice(0, 3)]);
    let tried = false, locked = false, sayTok = 0;
    // 词先占好位置、不显出来：选完再亮，格子不变高
    change(sh.q, `<div class="center"><button class="sbtn huge" id="say"><span class="c">${icon('speaker')}</span>听一听，是哪一个？</button></div>
      <div class="wgrid quad">${opts.map((o, k) => `<button class="wcard" data-o="${k}" aria-label="第 ${k + 1} 张图"><span class="p">${picHtml(o.pic)}</span><span class="name"><span class="e en">${esc(o.en)}</span><span class="c">${esc(o.cn)}</span></span></button>`).join('')}</div>`, dir);
    sh.count(`${i + 1} / ${qs.length}`);
    const pane = sh.q, btn = pane.querySelector('#say');
    async function say() {
      const tok = ++sayTok;
      btn.classList.add('on');
      await sound.play(wordKey(w));
      if (tok === sayTok) btn.classList.remove('on');
    }
    const reveal = (b, o) => { b.classList.add('told'); b.setAttribute('aria-label', o.en + ' ' + o.cn); };
    btn.onclick = () => btn.classList.contains('on') ? sound.stop() : say();
    pane.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
      if (locked) return;
      const o = opts[+b.dataset.o];
      reveal(b, o);
      if (o !== w) { tried = true; b.classList.add('wrong'); shake(b); sound.ding(false); b.disabled = true; return; }
      locked = true;
      b.classList.add('right');
      if (!tried) right++;
      ctx.save({ qs, i: i + 1, right });
      sound.ding(true);
      await wait(300); if (!alive()) return;
      await say(); if (!alive()) return;
      await wait(500); if (!alive()) return;
      i++; show();
    });
    say();
  }
  start();
}

const doneNav = ctx => `<div class="nav wrap-c"><button class="btn" id="again">${icon('redo')}再来一遍</button><button class="btn main" id="on">${esc(ctx.onNext.label)}${icon('next')}</button></div>`;
function bindDone(box, ctx, again) {
  box.querySelector('#again').onclick = again;
  box.querySelector('#on').onclick = ctx.onNext.go;
}
function done(box, right, n, key, ctx, again) {
  ctx.clear();
  const pct = Math.round(right / n * 100); store.record(key, pct);
  const s = pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 40 ? 1 : 0;
  const msg = right === n ? '全答对啦，真厉害！'
    : s === 3 ? '太棒啦，差一点点全对！'
    : s === 2 ? '很不错，再来一遍就能全对！'
    : '没关系，多听多练就会记住啦！';
  change(box, `<div class="done card"><span class="st"></span><h3>答对 ${right} / ${n} 题</h3><div class="zh">${msg}</div>${doneNav(ctx)}</div>`, 1);
  setStars(box.querySelector('.st'), s, 'done', 0);
  bindDone(box, ctx, again);
  if (key.startsWith('t:')) store.set('wstep:' + key.slice(2), 'read');  // 五步都做完：下次从“读”开始
}
