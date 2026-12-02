// 电子课本：翻书看原页，在书页上点读、整页听、跟读打分（可遮住背）、分角色表演。
// 平板横屏两页摊开（和纸书一样：1 封面单独，之后 2-3、4-5……成对），竖屏和手机一页。
import { book, cast, lineInfo, spotId, picHtml } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import * as asr from './asr.js';
import { record, to16k, playSamples, audioCtx } from './rec.js';
import { words as splitWords } from './scorer.js';
import { pageUrl, prefetchAll } from './pages.js';
import { esc, icon, toast, starsHtml, avatar, onLeave, micErrorMsg, asrErrorMsg, PRAISE, pick, levelOf, starsOf } from './app.js';

const TOTAL = 57, RATIO = 1414 / 2000;
const MODES = [
  { id: 'tap', name: '点读', ic: 'speaker' },
  { id: 'play', name: '听整页', ic: 'play' },
  { id: 'read', name: '跟读', ic: 'mic' },
  { id: 'act', name: '表演', ic: 'chat' },
];
const wait = ms => new Promise(r => setTimeout(r, ms));
const twoUp = () => matchMedia('(orientation: landscape) and (min-width: 700px)').matches;
const spreadOf = n => !twoUp() || n === 1 ? [n] : n % 2 === 0 ? [n, n + 1].filter(x => x <= TOTAL) : [n - 1, n];
const pageOf = n => book.pages[n - 1];
const labelOf = n => n <= 3 ? ['封面', '人物', '目录'][n - 1] : `第 ${n - 3} 页`;
// 播一处：一句就播一句，一个气泡里几句就连着播；被打断返回 false
async function say(id) {
  for (const k of id.split('+')) { if (!await sound.play(k)) return false; }
  return true;
}
const unitOf = n => book.units.find(u => u.pages && n >= u.pages[0] && n <= u.pages[1]);

export function reader(app, start) {
  let n = Math.min(TOTAL, Math.max(1, start || 1));
  let mode = store.get('mode', 'tap');
  if (!MODES.some(m => m.id === mode) || mode === 'act') mode = 'tap';
  let playingAll = false;
  let cover = false, slow = false, autoTurn = store.get('autoturn', false);
  let run = 0, rec = null, playing = null, busy = false, closed = false;
  const takes = {};
  store.set('page', n);

  app.innerHTML = `<div class="reader">
    <header class="rbar">
      <a class="rbtn back" href="#" aria-label="回到首页">${icon('back')}</a>
      <div class="modes" role="tablist">${MODES.map(m => `<button role="tab" data-m="${m.id}">${icon(m.ic)}<span>${m.name}</span></button>`).join('')}</div>
      <div class="ropts" id="ropts"></div>
    </header>
    <div class="stage" id="stage">
      <button class="turn prev" id="prev" aria-label="上一页">${icon('back')}</button>
      <div class="spread" id="spread"></div>
      <button class="turn next" id="next" aria-label="下一页">${icon('next')}</button>
    </div>
    <footer class="rfoot"><span id="plabel" class="pill"></span><input type="range" id="slider" min="1" max="${TOTAL}" aria-label="翻到第几页"><span id="pstars"></span></footer>
    <div class="sheet" id="sheet" hidden></div>
  </div>`;
  const $ = s => app.querySelector(s);
  const spread = $('#spread'), stage = $('#stage'), sheet = $('#sheet');

  function fit() {
    const pages = spread.children.length || 1;
    const h = Math.min(stage.clientHeight, (stage.clientWidth - 8) / (pages * RATIO));
    spread.style.setProperty('--ph', Math.floor(h) + 'px');
  }
  const ro = new ResizeObserver(() => { const s = spreadOf(n); if (s.length !== spread.children.length) show(n); else fit(); });
  ro.observe(stage);

  function spotHtml(p, s) {
    const id = spotId(s), [x, y, w, h] = s.b;
    if (id.startsWith('go:')) return `<button class="spot go" data-k="${id}" aria-label="翻到这一单元" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%"></button>`;
    const info = lineInfo(id); if (!info) return '';
    const padX = 0.018, padY = 0.011;  // 比字大一圈，孩子手指好点
    const best = store.best('r:' + id);
    return `<button class="spot ${info.word ? 'word' : ''}" data-k="${id}" aria-label="${esc(info.en)}"
      style="left:${(x - padX) * 100}%;top:${(y - padY) * 100}%;width:${(w + 2 * padX) * 100}%;height:${(h + 2 * padY) * 100}%">
      <span class="cover">${icon('eyeOff')}</span>${best != null ? `<span class="badge ${levelOf(best)}">${'★'.repeat(Math.max(1, starsOf(best)))}</span>` : ''}</button>`;
  }

  async function show(to, { keepRun = false } = {}) {
    if (!keepRun) stopAll();
    n = Math.min(TOTAL, Math.max(1, to));
    const ps = spreadOf(n);
    n = ps[0]; store.set('page', n);
    if (location.hash !== '#p' + n) history.replaceState(null, '', '#p' + n);  // 刷新后还在这一页
    spread.innerHTML = ps.map(p => `<div class="page" data-p="${p}"><img alt="课本${esc(labelOf(p))}"><div class="spots">${(pageOf(p)?.spots || []).map(s => spotHtml(p, s)).join('')}</div></div>`).join('');
    spread.classList.toggle('two', ps.length === 2);
    fit();
    ps.forEach(p => pageUrl(p).then(u => { const img = spread.querySelector(`[data-p="${p}"] img`); if (img) img.src = u; })
      .catch(e => { const pg = spread.querySelector(`[data-p="${p}"]`); if (pg) pg.classList.add('fail'); }));
    // 预先解开前后几页，翻过去不用等
    [ps[ps.length - 1] + 1, ps[ps.length - 1] + 2, ps[0] - 1].filter(p => p >= 1 && p <= TOTAL).forEach(p => pageUrl(p).catch(() => {}));
    spread.querySelectorAll('.spot').forEach(b => b.onclick = () => onSpot(b.dataset.k, b));
    $('#prev').disabled = n <= 1; $('#next').disabled = ps[ps.length - 1] >= TOTAL;
    $('#slider').value = n;
    $('#plabel').textContent = ps.map(labelOf).join(' · ').replace(/ · 第 /, '–').replace(/第 (\d+) 页–(\d+) 页/, '第 $1–$2 页');
    const keys = spotKeys(ps);
    $('#pstars').innerHTML = keys.length ? starsHtml(store.stars(keys.map(k => 'r:' + k))) : '';
    spread.classList.toggle('covered', mode === 'read' && cover);
    spread.classList.add('hint'); setTimeout(() => spread.classList.remove('hint'), 1200);
    renderOpts();
    if (!keepRun) hideSheet();
  }
  const spotKeys = ps => ps.flatMap(p => (pageOf(p)?.spots || []).map(spotId)).filter(id => lineInfo(id));
  const mark = k => spread.querySelectorAll('.spot').forEach(b => b.classList.toggle('now', b.dataset.k === k));

  // 这两页上能表演的对话：有两个以上角色、句子在这两页上的课
  function dialogs() {
    const keys = new Set(spotKeys(spreadOf(n)).flatMap(id => id.split('+')));
    const out = [];
    for (const u of book.units) for (const les of u.lessons) {
      const who = [...new Set(les.lines.map(l => l.who))].filter(w => !cast(w).narrator);
      if (who.length >= 2 && les.lines.some((_, i) => keys.has(`${les.id}-${i}`))) out.push({ les, who });
    }
    return out;
  }

  function renderOpts() {
    app.querySelectorAll('[data-m]').forEach(b => {
      b.classList.toggle('on', b.dataset.m === mode);
      b.setAttribute('aria-selected', b.dataset.m === mode);
      if (b.dataset.m === 'act') b.hidden = !dialogs().length;
    });
    if (mode === 'act' && !dialogs().length) mode = 'tap';
    const u = unitOf(n);
    const opts = [];
    if (mode === 'play') opts.push(`<button class="rbtn wide" id="pp">${icon(run && playingAll ? 'stop' : 'play')}<span>${playingAll ? '停' : '播放'}</span></button>`,
      `<button class="rbtn wide ${slow ? 'on' : ''}" id="slow">${icon('slow')}<span>慢速</span></button>`,
      `<button class="rbtn wide ${autoTurn ? 'on' : ''}" id="auto">${icon('next')}<span>自动翻页</span></button>`);
    if (mode === 'read') opts.push(`<button class="rbtn wide ${cover ? 'on' : ''}" id="cov">${icon('eyeOff')}<span>遮住</span></button>`);
    if (u?.words?.length) opts.push(`<a class="rbtn wide" href="#${u.id}/words">${icon('abc')}<span>单词</span></a>`);
    $('#ropts').innerHTML = opts.join('');
    const pp = $('#pp'); if (pp) pp.onclick = () => playingAll ? stopAll() : playPage();
    const sl = $('#slow'); if (sl) sl.onclick = () => { slow = !slow; sound.setRate(slow ? 0.75 : 1); renderOpts(); };
    const au = $('#auto'); if (au) au.onclick = () => { autoTurn = !autoTurn; store.set('autoturn', autoTurn); renderOpts(); };
    const cv = $('#cov'); if (cv) cv.onclick = () => { cover = !cover; spread.classList.toggle('covered', cover); renderOpts(); };
  }

  function stopAll() {
    const was = playingAll;
    run++; playingAll = false;
    if (was) setTimeout(renderOpts);
    sound.stop(); playing?.stop(); playing = null; rec?.stop();
    mark(null); spread.querySelectorAll('.spot.turn').forEach(b => b.classList.remove('turn'));
  }

  /* 点读 / 跟读：点一个气泡 */
  async function onSpot(k, el) {
    if (k.startsWith('go:')) { show(+k.slice(3)); return; }
    if (busy) return;
    if (mode === 'tap' || mode === 'play') {
      stopAll(); const my = run; mark(k);
      if (await say(k) && my === run) mark(null);
    } else if (mode === 'read') {
      readOne(k);
    } else if (mode === 'act') {
      stopAll(); const my = run; mark(k);
      if (await say(k) && my === run) mark(null);
    }
  }

  /* 听整页：从这两页第一句读到最后，读到哪亮哪 */
  async function playPage() {
    stopAll(); const my = run; playingAll = true; renderOpts();
    for (;;) {
      for (const k of spotKeys(spreadOf(n))) {
        if (my !== run) return;
        mark(k);
        if (!await say(k) || my !== run) return;
        await wait(slow ? 700 : 450);
      }
      const last = spreadOf(n).slice(-1)[0];
      if (!autoTurn || last >= TOTAL || my !== run) break;
      await show(last + 1, { keepRun: true });
      await wait(600);
    }
    if (my === run) { playingAll = false; mark(null); renderOpts(); }
  }

  /* 跟读：听原声 → 叮 → 孩子读 → 打分，结果在底部大字条 */
  async function readOne(k, { fromSheet = false } = {}) {
    stopAll(); const my = run; const info = lineInfo(k);
    const el = spread.querySelector(`.spot[data-k="${k}"]`);
    mark(k);
    openSheet(k, { state: 'listen' });
    if (!(cover && el && !el.classList.contains('open')) || fromSheet) {
      if (!await say(k) || my !== run) return;
    }
    sound.ding(true); await wait(380); if (my !== run) return;
    audioCtx(); asr.load().catch(() => {});
    try { rec = await record({ maxSec: 3 + splitWords(info.en).length * 0.9, onLevel: v => sheet.style.setProperty('--lv', 1 + v * 0.6) }); }
    catch (e) { rec = null; openSheet(k, { state: 'idle' }); toast(micErrorMsg(e), 5000); return; }
    openSheet(k, { state: 'rec' });
    const r = await rec.finished; rec = null;
    if (my !== run) return;
    if (!r.heard) { openSheet(k, { state: 'idle' }); toast('没听清，离近一点大声读吧', 3200); return; }
    takes[k] = r;
    busy = true; openSheet(k, { state: 'busy' });
    try {
      const res = await asr.score(await to16k(r.samples, r.rate), info.en, book.names);
      busy = false; if (my !== run || closed) return;
      store.record((cover ? 'c:' : 'r:') + k, res.score);
      if (cover) store.record('r:' + k, res.score);
      el?.classList.add('open');
      sound.ding(res.score >= 60);
      refreshBadges();
      openSheet(k, { state: 'done', res });
    } catch { busy = false; openSheet(k, { state: 'idle' }); toast(asrErrorMsg(), 4500); }
  }

  function refreshBadges() {
    spread.querySelectorAll('.spot').forEach(b => {
      const best = store.best('r:' + b.dataset.k);
      b.querySelector('.badge')?.remove();
      if (best != null) b.insertAdjacentHTML('beforeend', `<span class="badge ${levelOf(best)}">${'★'.repeat(Math.max(1, starsOf(best)))}</span>`);
    });
    const keys = spotKeys(spreadOf(n));
    $('#pstars').innerHTML = keys.length ? starsHtml(store.stars(keys.map(k => 'r:' + k))) : '';
  }

  function openSheet(k, { state, res }) {
    const info = lineInfo(k);
    const ws = splitWords(info.en);
    const s = res ? starsOf(res.score) : 0;
    const label = { listen: '先听一遍', rec: '大声读吧', busy: '打分中…', idle: '点我读', done: '再读一遍' }[state];
    sheet.hidden = false;
    sheet.innerHTML = `<button class="rbtn x" id="sx" aria-label="收起">${icon('del')}</button>
      <div class="sline">${info.word ? `<span class="spic">${picHtml(info.word.pic)}</span>` : info.who ? avatar(info.who) : ''}
        <div><div class="big en" lang="en">${ws.map((w, i) => `<span class="w ${res ? res.words[i]?.level || '' : ''}">${esc(w.show)}</span>`).join(' ')}</div><div class="zh">${esc(info.cn)}</div></div></div>
      <div class="sctrl">
        <button class="sbtn" id="so"><span class="c">${icon('speaker')}</span>听原声</button>
        <button class="mic ${state === 'rec' ? 'rec' : state === 'busy' ? 'busy' : ''}" id="sm"><span class="ring"></span><span class="c">${icon(state === 'rec' ? 'stop' : state === 'busy' ? 'spin' : 'mic')}</span><span>${label}</span></button>
        <button class="sbtn" id="sy" ${takes[k] ? '' : 'disabled'}><span class="c">${icon('ear')}</span>听我读的</button>
        ${res ? `<div class="sres">${starsHtml(s)}<div class="praise">${esc(pick(PRAISE[s]))}</div><div class="score ${levelOf(res.score)}">${res.score} 分</div></div>` : ''}
      </div>`;
    sheet.querySelector('#sx').onclick = () => { stopAll(); hideSheet(); };
    sheet.querySelector('#so').onclick = async () => { if (busy || rec) return; stopAll(); mark(k); await say(k); };
    sheet.querySelector('#sy').onclick = () => { if (busy || rec || !takes[k]) return; stopAll(); playing = playSamples(takes[k].samples, takes[k].rate); };
    sheet.querySelector('#sm').onclick = () => { if (rec) rec.stop(); else if (!busy) readOne(k, { fromSheet: true }); };
  }
  function hideSheet() { sheet.hidden = true; sheet.innerHTML = ''; }

  /* 表演：选一段对话和角色，别人的话自动说，轮到孩子时气泡闪，录完最后连起来听 */
  function pickRole() {
    stopAll();
    const ds = dialogs();
    sheet.hidden = false;
    sheet.innerHTML = `<button class="rbtn x" id="sx" aria-label="收起">${icon('del')}</button>
      ${ds.map((d, i) => `<div class="role-row"><span class="lesson en">${esc(d.les.title)}</span>
        <div class="roles">${d.who.map(w => `<button class="role" data-d="${i}" data-w="${esc(w)}">${avatar(w)}<span class="en">${esc(w)}</span></button>`).join('')}</div></div>`).join('')}
      <p class="tip">选一个角色，听到“叮”就轮到你说</p>`;
    sheet.querySelector('#sx').onclick = hideSheet;
    sheet.querySelectorAll('.role').forEach(b => b.onclick = () => act(ds[+b.dataset.d].les, b.dataset.w));
  }
  // 某一句在哪一页、在哪个气泡里（优先当前这两页）
  const idsWith = k => (p) => (pageOf(p)?.spots || []).map(spotId).filter(id => id.split('+').includes(k));
  const pageWith = k => spreadOf(n).find(p => idsWith(k)(p).length) || (book.pages.findIndex((_, i) => idsWith(k)(i + 1).length) + 1);
  const spotOf = k => spreadOf(n).flatMap(p => idsWith(k)(p))[0] || null;
  async function act(les, me) {
    stopAll(); const my = run;
    const lines = les.lines.map((l, i) => ({ ...l, k: `${les.id}-${i}` }));
    const mine = {};
    sheet.hidden = false;
    const status = (t, extra = '') => { sheet.innerHTML = `<button class="rbtn x" id="sx" aria-label="停下">${icon('del')}</button><div class="act-st">${avatar(me)}<b class="en">${esc(me)}</b><span>${t}</span>${extra}</div>`; sheet.querySelector('#sx').onclick = () => { stopAll(); hideSheet(); }; };
    for (let j = 0; j < lines.length; j++) {
      const ln = lines[j];
      if (my !== run) return;
      const pg = pageWith(ln.k);
      if (pg && !spreadOf(n).includes(pg)) { await show(pg, { keepRun: true }); await wait(500); }
      const sid = spotOf(ln.k); mark(sid);
      if (ln.who !== me) { status('听别人说…'); if (!await sound.play(ln.k) || my !== run) return; await wait(350); continue; }
      const el = sid && spread.querySelector(`.spot[data-k="${sid}"]`);
      el?.classList.add('turn'); status('轮到你了，大声说！');
      sound.ding(true); await wait(420); if (my !== run) return;
      try { rec = await record({ maxSec: 3 + splitWords(ln.en).length * 0.9 }); } catch (e) { toast(micErrorMsg(e), 5000); stopAll(); hideSheet(); return; }
      const r = await rec.finished; rec = null; el?.classList.remove('turn');
      if (my !== run) return;
      if (!r.heard) { status('没听清，再来一次'); await wait(900); j--; continue; }
      mine[ln.k] = r;
      to16k(r.samples, r.rate).then(a => asr.score(a, ln.en, book.names)).then(res => {
        store.record('o:' + ln.k, res.score);
        if (sid === ln.k) store.record('r:' + ln.k, res.score);  // 气泡就是这一句时，书页上的星星也算
        refreshBadges();
      }).catch(() => {});
    }
    if (my !== run) return;
    mark(null);
    status('演完啦！', `<button class="btn main" id="rp">${icon('ear')}听完整表演</button><button class="btn" id="ra">${icon('redo')}再演一遍</button>`);
    sheet.querySelector('#rp').onclick = () => replay(lines, mine, me);
    sheet.querySelector('#ra').onclick = () => act(les, me);
  }
  async function replay(lines, mine, me) {
    sound.stop(); playing?.stop(); run++; const my = run;
    for (const ln of lines) {
      if (my !== run) return;
      const pg = pageWith(ln.k);
      if (pg && !spreadOf(n).includes(pg)) { await show(pg, { keepRun: true }); await wait(400); }
      mark(spotOf(ln.k));
      if (ln.who === me && mine[ln.k]) { playing = playSamples(mine[ln.k].samples, mine[ln.k].rate); await playing.ended; playing = null; }
      else if (!await sound.play(ln.k)) return;
      await wait(300);
    }
    if (my === run) mark(null);
  }

  /* 翻页：箭头、左右滑、拖页码条、键盘 */
  $('#prev').onclick = () => show(spreadOf(n)[0] - 1);
  $('#next').onclick = () => show(spreadOf(n).slice(-1)[0] + 1);
  $('#slider').oninput = e => show(+e.target.value);
  let sx = null;
  stage.addEventListener('pointerdown', e => { sx = e.clientX; }, { passive: true });
  stage.addEventListener('pointerup', e => {
    if (sx == null) return; const dx = e.clientX - sx; sx = null;
    if (Math.abs(dx) > 70) dx < 0 ? $('#next').click() : $('#prev').click();
  }, { passive: true });
  const onKey = e => { if (e.key === 'ArrowLeft') $('#prev').click(); if (e.key === 'ArrowRight') $('#next').click(); };
  addEventListener('keydown', onKey);
  app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
    stopAll(); hideSheet(); mode = b.dataset.m; store.set('mode', mode);
    spread.classList.toggle('covered', mode === 'read' && cover);
    renderOpts();
    if (mode === 'act') pickRole();
    if (mode === 'read' || mode === 'act') asr.load().catch(() => {});
  });

  onLeave(() => { closed = true; stopAll(); ro.disconnect(); removeEventListener('keydown', onKey); sound.setRate(1); });
  show(n);
  if (mode === 'read') asr.load().catch(() => {});
  setTimeout(() => prefetchAll(TOTAL, spreadOf(n)), 4000);
}
