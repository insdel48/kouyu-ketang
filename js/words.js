// 学单词五步：读（跟读打分）记（翻卡片）写（拼字母）用（填进句子）练（听音选图）
import { book, wordKey, exKey, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import { drill, esc, icon, starsHtml, toast, onLeave } from './app.js';

const STEPS = [
  ['read', '读', 'mic'],
  ['remember', '记', 'card'],
  ['write', '写', 'pencil'],
  ['use', '用', 'chat'],
  ['test', '练', 'ear'],
];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const wait = ms => new Promise(r => setTimeout(r, ms));

export function wordsView(root, u, step) {
  const ws = u.words || [];
  if (!ws.length) { root.innerHTML = '<p class="empty">这个单元还没有单词练习</p>'; return; }
  // 其他单元的词，凑选项用
  const others = book.units.flatMap(x => x.words || []).filter(w => !ws.includes(w));
  let stepRun = 0, stepDispose = null;

  root.innerHTML = `<div class="center"><div class="seg" role="tablist">${STEPS.map(([id, n, ic]) =>
    `<button role="tab" aria-selected="false" data-s="${id}">${icon(ic)}${n}</button>`).join('')}</div></div><div id="ws" class="stage"></div>`;
  const tabs = [...root.querySelectorAll('[data-s]')];
  const box = root.querySelector('#ws');

  function openStep(next) {
    step = STEPS.some(s => s[0] === next) ? next : store.get('wstep', 'read');
    store.set('wstep', step);
    stepRun++;
    stepDispose?.(); stepDispose = null;
    sound.stop();
    tabs.forEach(b => {
      const on = b.dataset.s === step;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    const my = stepRun;
    const alive = () => my === stepRun && box.isConnected;
    stepDispose = ({ read, remember, write, use, test })[step](box, ws, others, u, alive) || null;
  }

  tabs.forEach(b => b.onclick = () => {
    history.replaceState(null, '', `#${u.id}/words/${b.dataset.s}`);
    openStep(b.dataset.s);
  });
  onLeave(() => { stepRun++; stepDispose?.(); stepDispose = null; });
  openStep(step);
}

function read(box, ws) {
  return drill(box, ws.map(w => ({ key: wordKey(w), en: w.en, cn: w.cn, pic: w.pic })), { mode: 'word', prefix: 'r:' });
}

function remember(box, ws) {
  let q = shuffle(ws), back = false;
  function show() {
    if (!q.length) {
      box.innerHTML = `<div class="done card">${starsHtml(3)}<h3>全部记住啦！</h3><button class="btn main" id="re">${icon('redo')}再翻一遍</button></div>`;
      box.querySelector('#re').onclick = () => { q = shuffle(ws); back = false; show(); };
      return;
    }
    const w = q[0];
    box.innerHTML = `<div class="card flip" id="fc" role="button" aria-label="${back ? '再听一遍读音' : '翻开卡片'}">
        <div class="pic">${picHtml(w.pic)}</div>
        ${back ? `<div class="big en" lang="en">${esc(w.en)}</div><div class="zh">${esc(w.cn)}</div><div class="tip">${icon('speaker')} 点卡片再听一遍</div>` : `<div class="zh" style="font-size:24px">${esc(w.cn)}</div><div class="tip">英语怎么说？点卡片翻开</div>`}
      </div>
      <div class="nav" style="justify-content:center;gap:16px">${back ? `<button class="btn" id="no">${icon('redo')}还不熟</button><button class="btn main" id="yes">${icon('check')}记住了</button>` : `<button class="btn main" id="flip">翻开看看</button>`}</div>
      <p class="tip">还剩 ${q.length} 张</p>`;
    const flip = () => { back = true; show(); sound.play(wordKey(w)); };
    box.querySelector('#fc').onclick = () => back ? sound.play(wordKey(w)) : flip();
    const f = box.querySelector('#flip'); if (f) f.onclick = flip;
    const y = box.querySelector('#yes'); if (y) y.onclick = () => { q.shift(); back = false; show(); };
    const n = box.querySelector('#no'); if (n) n.onclick = () => { q.push(q.shift()); back = false; show(); };
  }
  show();
}

function write(box, ws, others, u, alive) {
  let i = 0, right = 0;
  function show() {
    if (!alive()) return;
    if (i >= ws.length) return done(box, right, ws.length, 'w:' + u.id, () => { i = 0; right = 0; show(); });
    const w = ws[i], target = w.en.toLowerCase(), letters = [...target].filter(c => /[a-z]/.test(c));
    const extra = shuffle([...'abcdefghijklmnopqrstuvwxyz'].filter(c => !letters.includes(c))).slice(0, letters.length > 6 ? 1 : 2);
    const keys = shuffle([...letters, ...extra].map((c, k) => ({ c, k })));
    let typed = [], locked = false, sayTok = 0;
    async function say() {
      const tok = ++sayTok;
      const btn = box.querySelector('#say');
      btn?.classList.add('on');
      await sound.play(wordKey(w));
      if (tok === sayTok && alive()) box.querySelector('#say')?.classList.remove('on');
    }
    function draw(state) {
      let p = 0;
      box.innerHTML = `<div class="card" style="text-align:center"><div class="pic">${picHtml(w.pic)}</div><div class="zh">${esc(w.cn)}</div>
        <div class="slots en" lang="en">${[...target].map(c => /[a-z]/.test(c) ? `<span class="slot ${state || ''}">${esc(typed[p++]?.c || '')}</span>` : `<span class="slot gap">${c === ' ' ? '' : esc(c)}</span>`).join('')}</div>
        <button class="sbtn" id="say" style="margin:auto"><span class="c">${icon('speaker')}</span>听读音</button></div>
        <p class="tip" style="margin:0">按顺序点字母，拼出这个词</p>
        <div class="keys en">${keys.map(x => `<button class="key" data-k="${x.k}" ${typed.includes(x) || locked ? 'disabled' : ''}>${esc(x.c)}</button>`).join('')}</div>
        <div class="nav" style="justify-content:center;gap:16px"><button class="btn" id="del" ${typed.length && !locked ? '' : 'disabled'}>${icon('del')}删一个</button><button class="btn" id="skip" ${locked ? 'disabled' : ''}>看答案</button></div>
        <p class="tip">${i + 1} / ${ws.length}</p>`;
      box.querySelector('#say').onclick = say;
      box.querySelector('#del').onclick = () => { if (locked) return; typed.pop(); draw(); };
      box.querySelector('#skip').onclick = async () => {
        if (locked) return;
        locked = true;
        typed = letters.map(c => ({ c })); draw('good');
        await say(); if (!alive()) return;
        await wait(1200); if (!alive()) return;
        i++; show();
      };
      box.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
        if (locked) return;
        typed.push(keys.find(x => x.k === +b.dataset.k));
        if (typed.length < letters.length) return draw();
        locked = true;
        const ok = typed.map(x => x.c).join('') === letters.join('');
        draw(ok ? 'good' : 'bad'); sound.ding(ok);
        if (ok) {
          right++; store.record('w:' + wordKey(w), 100);
          await wait(500); if (!alive()) return;
          await say(); if (!alive()) return;
          await wait(400); if (!alive()) return;
          i++; show();
        } else {
          toast('拼错啦，听听读音再试一次');
          await wait(900); if (!alive()) return;
          locked = false; typed = []; draw();
        }
      });
    }
    draw(); say();
  }
  show();
}

function use(box, ws, others, u, alive) {
  const qs = shuffle(ws.filter(w => w.ex && new RegExp(`\\b${w.en}\\b`, 'i').test(w.ex)));
  if (!qs.length) { box.innerHTML = '<p class="empty">这个单元还没有句子填空练习</p>'; return; }
  let i = 0, right = 0, miss = false;
  function show() {
    if (!alive()) return;
    if (i >= qs.length) return done(box, right, qs.length, 'u:' + u.id, () => { i = 0; right = 0; show(); });
    const w = qs[i], re = new RegExp(`\\b${w.en}\\b`, 'i');
    const pool = [...ws, ...others].filter(x => x !== w && x.en.toLowerCase() !== w.en.toLowerCase());
    const opts = shuffle([w, ...shuffle(pool).slice(0, 2)]);
    const parts = w.ex.split(re);
    let locked = false;
    box.innerHTML = `<div class="card" style="text-align:center"><div class="pic">${picHtml(w.pic)}</div><div class="big en" lang="en">${esc(parts[0])}<span class="blank" id="bl">&nbsp;</span>${esc(parts[1] || '')}</div><div class="zh">${esc(w.exCn || '')}</div></div>
      <p class="tip">选一个词，填进句子里</p>
      <div class="wgrid">${opts.map((o, k) => `<button class="wcard" data-o="${k}"><span class="p">${picHtml(o.pic)}</span><span class="e en">${esc(o.en)}</span><span class="c">${esc(o.cn)}</span></button>`).join('')}</div>
      <p class="tip">${i + 1} / ${qs.length}</p>`;
    box.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
      if (locked) return;
      const o = opts[+b.dataset.o];
      if (o !== w) { miss = true; b.classList.add('wrong'); sound.ding(false); setTimeout(() => b.classList.remove('wrong'), 400); return; }
      locked = true;
      b.classList.add('right'); sound.ding(true);
      box.querySelector('#bl').textContent = w.ex.match(re)[0];
      if (!miss) right++;
      miss = false;
      await sound.play(exKey(w)); if (!alive()) return;
      await wait(500); if (!alive()) return;
      i++; show();
    });
  }
  show();
}

function test(box, ws, others, u, alive) {
  const qs = shuffle(ws).slice(0, 10);
  let i = 0, right = 0;
  function show() {
    if (!alive()) return;
    if (i >= qs.length) return done(box, right, qs.length, 't:' + u.id, () => { i = 0; right = 0; show(); });
    const w = qs[i];
    const pool = shuffle([...ws, ...others].filter(x => x !== w && x.pic !== w.pic));
    const opts = shuffle([w, ...pool.slice(0, 3)]);
    let tried = false, locked = false, sayTok = 0;
    box.innerHTML = `<div class="center"><button class="sbtn" id="say"><span class="c" style="width:88px;height:88px;font-size:40px">${icon('speaker')}</span>听一听，是哪一个？</button></div>
      <div class="wgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">${opts.map((o, k) => `<button class="wcard" data-o="${k}" style="padding:22px 8px"><span class="p" style="font-size:64px">${picHtml(o.pic)}</span></button>`).join('')}</div>
      <p class="tip">${i + 1} / ${qs.length}</p>`;
    async function say() {
      const tok = ++sayTok;
      const btn = box.querySelector('#say');
      btn?.classList.add('on');
      await sound.play(wordKey(w));
      if (tok === sayTok && alive()) box.querySelector('#say')?.classList.remove('on');
    }
    box.querySelector('#say').onclick = say;
    box.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
      if (locked) return;
      const o = opts[+b.dataset.o];
      if (o !== w) { tried = true; b.classList.add('wrong'); sound.ding(false); b.insertAdjacentHTML('beforeend', `<span class="e en">${esc(o.en)}</span><span class="c">${esc(o.cn)}</span>`); b.disabled = true; return; }
      locked = true;
      b.classList.add('right'); b.insertAdjacentHTML('beforeend', `<span class="e en">${esc(o.en)}</span><span class="c">${esc(o.cn)}</span>`);
      if (!tried) right++;
      sound.ding(true);
      await wait(300); if (!alive()) return;
      await say(); if (!alive()) return;
      await wait(500); if (!alive()) return;
      i++; show();
    });
    say();
  }
  show();
}

function done(box, right, n, key, again) {
  const pct = Math.round(right / n * 100); store.record(key, pct);
  const s = pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 40 ? 1 : 0;
  const msg = right === n ? '全答对啦，真厉害！'
    : s === 3 ? '太棒啦，差一点点全对！'
    : s === 2 ? '很不错，再练一遍就能全对！'
    : '没关系，多听多练就会记住啦！';
  box.innerHTML = `<div class="done card">${starsHtml(s)}<h3>答对 ${right} / ${n} 题</h3><div class="zh">${msg}</div>
    <button class="btn main" id="again">${icon('redo')}再练一遍</button></div>`;
  box.querySelector('#again').onclick = again;
}
