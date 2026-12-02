// 电子课本：翻书看原页，在书页上点读、整页听、跟读打分（可遮住背）、分角色表演。
// 平板横屏两页摊开（和纸书一样：1 封面单独，之后 2-3、4-5……成对），竖屏和手机一页。
import { book, cast, lineInfo, spotId, picHtml, audioKeys, tapBoxes } from './data.js';
import * as store from './store.js';
import * as sound from './sound.js';
import * as asr from './asr.js';
import { recordAsking, prepareMic, playSamples, audioCtx } from './rec.js';
import { words as splitWords } from './scorer.js';
import { pageUrl, pageFile, prefetchAll } from './pages.js';
import { makeBook } from './book3d.js';
import { makeSheet } from './sheet.js';
import { swap, change, pop, enter, flipX, slideThumb, countTo, ms } from './motion.js';
import { esc, icon, toast, starsHtml, setStars, avatar, onLeave, micErrorMsg, noVoiceMsg, asrErrorMsg, busyText, PRAISE, pick, levelOf, starsOf } from './app.js';

const TOTAL = 57;
const MODES = [
  { id: 'tap', name: '点读', ic: 'speaker' },
  { id: 'play', name: '听整页', ic: 'play' },
  { id: 'read', name: '跟读', ic: 'mic' },
  { id: 'act', name: '表演', ic: 'chat' },
];
const wait = ms => new Promise(r => setTimeout(r, ms));
const twoUp = () => matchMedia('(orientation: landscape) and (min-width: 700px)').matches;
const pageOf = n => book.pages[n - 1];
const labelOf = n => n <= 3 ? ['封面', '人物', '目录'][n - 1] : `第 ${n - 3} 页`;
// 播一处：一句就播一句，一个气泡里几句就连着播；被打断返回 false
async function say(id, opt) {
  for (const k of id.split('+')) { if (!await sound.play(k, opt)) return false; }
  return true;
}
const unitOf = n => book.units.find(u => u.pages && n >= u.pages[0] && n <= u.pages[1]);

export function reader(app, start) {
  let n = Math.min(TOTAL, Math.max(1, start || 1)), want = n;  // n 摊开面的第一页；want 真正要看的那页（可能是右页，转屏时留在它）
  // 听整页、表演是“正在做的事”，做完或停下就回到点读；只有点读、跟读会一直留着
  let mode = store.get('mode', 'tap') === 'read' ? 'read' : 'tap';
  let playingAll = false;
  let cover = false, slow = store.get('slow', false), autoTurn = store.get('autoturn', false);
  let run = 0, rec = null, playing = null, busy = 0, reading = 0, scrub = 0, resume = false, sheetSpot = null, closed = false, sheetKey = null, secret = null, held = false;  // secret：正遮着背的那句
  const takes = {}, lastScore = {}, hinted = new Set();

  app.innerHTML = `<div class="reader">
    <header class="rbar">
      <a class="rbtn back" href="#" aria-label="回到首页">${icon('back')}</a>
      <div class="modes" role="group" aria-label="怎么用这本书">${MODES.map(m => `<button data-m="${m.id}" aria-label="${m.name}"><span class="ic">${icon(m.ic)}</span><span class="tx">${m.name}</span></button>`).join('')}</div>
      <div class="ropts" id="ropts"></div>
    </header>
    <div class="rstage" id="stage">
      <button class="pgbtn prev" id="prev" aria-label="上一页">${icon('back')}</button>
      <div class="lift" id="lift"><div class="book" id="spread"></div></div>
      <button class="pgbtn next" id="next" aria-label="下一页">${icon('next')}</button>
    </div>
    <footer class="rfoot"><span id="plabel" class="pill"></span><input type="range" id="slider" min="1" max="${TOTAL}" aria-label="翻到第几页"><span id="pstars" class="pstars"></span></footer>
    <div class="sheet" id="sheet"></div>
  </div>`;
  const $ = s => app.querySelector(s);
  const spread = $('#spread'), stage = $('#stage'), slider = $('#slider'), root = $('.reader');
  const sheet = makeSheet($('#sheet'), { icon, onClose: () => guard(() => { stopAll(); hideSheet(); }, 'close'), onMove: (dy, now) => liftBook(dy, now) });
  const bk = makeBook(stage, spread, { total: TOTAL, build: buildPage, onTurn: (i, v) => turnTo(bk.pagesAt(i)[0], { v }), onSettle: settled, canDrag: () => !rec && !acting });
  // 表演中：一不小心碰到不会断。翻页的都收起来；要走的（收起、换用法、返回）得连点两次
  // 系统的返回键也一样：演的时候多垫一层历史，按一次只提醒
  // acting：表演的面板开着（翻页、点气泡都不理，录好的不会误丢）；performing：正在演（要走得连点两次）
  let acting = false, performing = false, armed = 0, armedFor = '', padded = false;
  let padId = 0;
  const pad = () => { history.pushState({ acting: padId = Date.now() }, ''); padded = true; };
  function setActing(on) {
    const was = acting;
    acting = performing = on; armed = 0;
    if (on) { scrub++; if (!was) pad(); }
    else if (was && !closed && history.state?.acting === padId) history.back();
    root.classList.toggle('acting', on);
    ['#prev', '#next', '#ropts'].forEach(q => { $(q).inert = on; });  // 藏起来的按钮键盘也按不到
    slider.disabled = on;
  }
  function guard(go, what) {
    if (!performing || Date.now() < armed && armedFor === what) { armed = 0; return go(); }
    armed = Date.now() + 3000; armedFor = what;
    toast('还在表演呢，再点一次就不演了', 3000);
  }
  const ps = () => spreadOf(n);
  const spreadOf = p => bk.pagesAt(bk.idxOf(p));
  const curPages = () => ps().map(p => bk.loaded(p)).filter(Boolean);
  const spots = () => curPages().flatMap(p => [...p.querySelectorAll('.spot')]);
  const spotEl = k => spots().find(b => b.dataset.k === k);

  const ro = new ResizeObserver(() => {
    // 读着、跟读面板开着的时候转屏：留在那一页
    const keep = playingAll && reading || (sheet.open && sheetSpot ? +sheetSpot.closest('.page').dataset.p : 0) || want;
    if (bk.layout(twoUp(), keep)) { want = keep; n = bk.pages[0]; chrome(); markLive(); nextLabel(); }
    if (sheet.open) liftBook(0, true);
  });
  ro.observe(stage);

  function spotHtml(s, [x, y, w, h, z]) {
    const id = spotId(s);
    if (id.startsWith('go:')) return `<button class="spot link" data-k="${id}" aria-label="翻到这一单元" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%"></button>`;
    const info = lineInfo(id); if (!info) return '';
    const best = store.best('r:' + id);
    return `<button class="spot ${info.word ? 'word' : ''}" data-k="${id}" aria-label="${esc(info.en)}"
      style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%;z-index:${z}">
      <span class="mask">${icon('eyeOff')}</span>${best != null ? badgeHtml(best) : ''}</button>`;
  }
  const badgeHtml = best => starsOf(best) ? `<span class="badge ${levelOf(best)}">${'★'.repeat(starsOf(best))}</span>` : '';

  function buildPage(p) {
    const el = document.createElement('div'), list = pageOf(p)?.spots || [], boxes = tapBoxes(list);
    el.className = 'page'; el.dataset.p = p;
    el.innerHTML = `<span class="pmsg">课本加载中…</span><img alt="课本${esc(labelOf(p))}"><div class="spots">${list.map((s, i) => spotHtml(s, boxes[i])).join('')}</div><i class="shade"></i>`;
    el._shade = el.querySelector('.shade');
    el.querySelectorAll('.spot').forEach(b => b.onclick = () => onSpot(b.dataset.k, b));
    // 点到了没有字的地方：亮一下哪里能点
    el.querySelector('.spots').onclick = e => { if (e.target === e.currentTarget && !acting && mode !== 'play') hintPage(el); };
    el.querySelector('.pmsg').onclick = () => el.classList.contains('fail') && loadImg(el, p);
    loadImg(el, p);
    return el;
  }
  // 图先解好码再显出来，翻页途中不卡也不闪
  async function loadImg(el, p) {
    const img = el.querySelector('img'), msg = el.querySelector('.pmsg');
    el.classList.remove('fail'); msg.textContent = '课本加载中…';
    clearTimeout(el._again);
    const t0 = performance.now();
    try {
      img.src = await pageUrl(p);
      await img.decode();
      if (performance.now() - t0 < 120) img.style.transition = 'none';  // 本来就在手边的，直接显示
      el.classList.add('in');
      if (el._hint) hintPage(el);
    } catch {
      if (closed) return;
      el.classList.add('fail'); msg.textContent = navigator.onLine === false ? '没连上网，连上就会自己出来' : '这一页没出来，点一下再试';
      el._again = setTimeout(() => el.isConnected && loadImg(el, p), 8000);
    }
  }

  function settled() {
    if (closed) return;
    markLive();
    if (resume) { resume = false; playPage(); return; }
    // 第一次看到这两页时，亮一下哪里能点；看过就不再闪
    ps().filter(p => !hinted.has(p)).forEach(p => {
      hinted.add(p);
      const el = bk.loaded(p); if (el && mode !== 'act') hintPage(el);
    });
  }
  // 图还没出来的，等出来了再亮
  function hintPage(el) {
    el._hint = !el.classList.contains('in');
    if (el._hint) return;
    clearTimeout(el._hintT);
    el.classList.add('hint');
    el._hintT = setTimeout(() => el.classList.remove('hint'), 900);
  }
  function markLive() {
    const cur = new Set(ps());
    spread.querySelectorAll('.page').forEach(el => {
      const on = cur.has(+el.dataset.p);
      el.classList.toggle('live', on); el.inert = !on;
      if (!on) el.querySelectorAll('.spot.open').forEach(b => b.classList.remove('open'));
    });
  }

  // 翻到第 to 页。keepRun：读着、演着自动翻，不打断
  // quiet：正拖着页码条，先不接着听
  function turnTo(to, { keepRun = false, instant = false, quiet = false, v = 0 } = {}) {
    if (acting && !keepRun) return Promise.resolve();  // 表演时只有表演自己能翻
    scrub++;  // 页码条还没换好的那次作废
    sheetSpot = null;  // 去新的页了：转屏时留在新页
    if (!keepRun) {
      const go = !quiet && (playingAll || resume || held);  // 听着整页时自己翻页：翻过去接着听
      stopAll(); hideSheet(); resume = go;
      if (go) { mode = 'play'; }
    }
    want = Math.min(TOTAL, Math.max(1, to));
    n = spreadOf(want)[0];
    chrome();
    spread.querySelectorAll('.page.live').forEach(el => { if (!ps().includes(+el.dataset.p)) { el.classList.remove('live'); el.inert = true; } });  // 正在翻走的页不再接点击和键盘
    return bk.go(bk.idxOf(n), { instant, v });
  }
  // 书页以外跟着页码变的东西
  function chrome() {
    store.set('page', n);
    if (location.hash !== '#p' + n) history.replaceState(history.state, '', '#p' + n);  // 刷新后还在这一页
    $('#prev').disabled = n <= 1; $('#next').disabled = ps().at(-1) >= TOTAL;
    const label = pageLabel(ps());
    if (document.activeElement !== slider || +slider.value !== n) slider.value = n;
    slider.setAttribute('aria-valuetext', label);
    $('#plabel').textContent = label;
    pageStars();
    renderOpts();
  }
  const pageLabel = a => a.map(labelOf).join(' · ').replace(/ · 第 /, '–').replace(/第 (\d+) 页–(\d+) 页/, '第 $1–$2 页');
  function pageStars() {
    const keys = spotKeys(ps());
    setStars($('#pstars'), keys.length ? store.stars(keys.map(k => 'r:' + k)) : null, 'page' + n);
  }
  const spotKeys = a => a.flatMap(p => (pageOf(p)?.spots || []).map(spotId)).filter(id => lineInfo(id));
  // x：气泡本身，或句子的 key（同一句在两页上都有时，用气泡本身才不会亮错）
  function mark(x) {
    const el = typeof x === 'string' ? spotEl(x) : x;
    spread.querySelectorAll('.spot.now').forEach(b => { if (b !== el) b.classList.remove('now'); });
    el?.classList.add('now');
  }
  // 面板会挡住点的那个气泡时，把书往上托到刚好露出来；面板收了书落回去
  // dy：面板正被往下拉了多少；now：手正拖着、窗口正在变，直接跟上不做动画
  function liftBook(dy = 0, now = false) {
    let up = 0;
    const L = $('#lift');
    const el = sheet.open && sheetKey && (sheetSpot?.closest('.page.live') && sheetSpot.dataset.k === sheetKey ? sheetSpot : spotEl(sheetKey));
    if (el) {
      const cur = new DOMMatrix(getComputedStyle(L).transform).m42, r = el.getBoundingClientRect();
      up = Math.max(0, r.bottom - cur + 16 - sheet.rect().top - dy);
      up = Math.max(0, Math.min(up, r.top - cur - stage.getBoundingClientRect().top - 4));  // 别托到顶栏后面去
    }
    L.style.transition = now ? 'none' : '';
    L.style.transform = up ? `translateY(${-Math.round(up)}px)` : '';
  }

  // 能表演的课（有两个以上角色）和它在书上的页：句子最多的那一页（故事跨两页就是两页）。别的页借用了一句不算
  const PLAYS = book.units.flatMap(u => u.lessons).map(les => {
    const who = [...new Set(les.lines.map(l => l.who))].filter(w => !cast(w).narrator);
    const cnt = book.pages.map((_, i) => { const ids = new Set(spotKeys([i + 1]).flatMap(id => id.split('+'))); return les.lines.filter((_, j) => ids.has(`${les.id}-${j}`)).length; });
    const top = Math.max(...cnt);
    return { les, who, pages: top ? cnt.flatMap((c, i) => c === top ? [i + 1] : []) : [] };
  }).filter(x => x.who.length >= 2 && x.pages.length);
  const dialogs = () => PLAYS.filter(x => x.pages.some(p => ps().includes(p)));

  // 顶栏右边的按钮：一个功能一个按钮，只增减变了的，不整排重画
  const OPTS = {
    slow: { tag: 'button', name: '慢速', html: `${icon('slow')}<span>慢速</span>`, on: () => { slow = !slow; store.set('slow', slow); sound.setRate(slow ? 0.75 : 1); renderOpts(); } },
    auto: { tag: 'button', name: '自动翻页', html: `${icon('autoTurn')}<span>自动翻页</span>`, on: () => { autoTurn = !autoTurn; store.set('autoturn', autoTurn); renderOpts(); } },
    cov: { tag: 'button', name: '遮住', html: `${icon('eyeOff')}<span>遮住</span>`, on: () => { cover = !cover; spots().forEach(b => b.classList.remove('open')); stopAll(); hideSheet(); renderOpts(); if (cover && !store.get('covertold', false)) { store.set('covertold', true); toast('字藏起来啦，点黄色块，试着背出来'); } } },
    word: { tag: 'a', name: '单词游戏', html: `${icon('abc')}<span>单词</span>` },
  };
  let first = true;
  function renderOpts() {
    app.querySelectorAll('[data-m]').forEach(b => {
      b.classList.toggle('on', b.dataset.m === mode);
      b.setAttribute('aria-pressed', b.dataset.m === mode);
      if (b.dataset.m === 'play') {
        const on = mode === 'play';
        swap(b.querySelector('.ic'), icon(on ? 'stop' : 'play'), { s: 0.6 }); swap(b.querySelector('.tx'), on ? '停下' : '听整页');
        b.setAttribute('aria-label', on ? '停下' : '听整页');
      }
    });
    slideThumb($('.modes'));
    spread.classList.toggle('covered', mode === 'read' && cover);
    const u = [unitOf(want), ...ps().map(unitOf)].find(x => x?.words?.length), box = $('#ropts'), keys = spotKeys(ps());
    const ids = [...(mode === 'play' ? ['auto'] : mode === 'read' && keys.some(id => !lineInfo(id).word) ? ['cov'] : []), ...(keys.length ? ['slow'] : []), ...(u ? ['word'] : [])];
    const stay = [...box.querySelectorAll(':scope > [data-o]')].filter(el => ids.includes(el.dataset.o));
    flipX(first ? [] : stay, () => {
      box.querySelectorAll(':scope > [data-o]').forEach(el => { if (!ids.includes(el.dataset.o)) el.remove(); });
      ids.forEach((id, i) => {
        if (box.querySelector(`:scope > [data-o="${id}"]`)) return;
        const el = document.createElement(OPTS[id].tag); el.className = 'rbtn wide'; el.dataset.o = id; el.innerHTML = OPTS[id].html;
        el.setAttribute('aria-label', OPTS[id].name);
        if (OPTS[id].on) el.onclick = OPTS[id].on;
        box.insertBefore(el, box.children[i] || null);
        if (!first) enter(el, { s: 0.9 });
      });
    });
    ids.forEach(id => {
      const el = box.querySelector(`:scope > [data-o="${id}"]`);
      if (id === 'word') { el.setAttribute('href', `#${u.id}/words`); return; }
      const on = { slow, auto: autoTurn, cov: cover }[id]; el.classList.toggle('on', on); el.setAttribute('aria-pressed', on);
    });
    first = false;
  }

  const isBusy = () => busy && busy === run;  // 离开了那次跟读，它的打分不再挡着别的
  // keepAct：表演的面板留着（再来一遍、听完整表演）
  function stopAll({ keepAct = false } = {}) {
    const was = playingAll || resume;
    run++; playingAll = false; reading = 0; resume = false; held = false;
    if (!keepAct) setActing(false);
    if (was && mode === 'play') { mode = 'tap'; renderOpts(); }
    sound.stop(); playing?.stop(); playing = null; rec?.stop();
    mark(null); spread.querySelectorAll('.spot.myturn').forEach(b => b.classList.remove('myturn'));
  }

  /* 点读 / 跟读：点一个气泡 */
  async function onSpot(k, el) {
    if (k.startsWith('go:')) { if (el.closest('.page.live')) turnTo(+k.slice(3)); return; }
    if (acting || !el.closest('.page.live')) return;
    const same = el.classList.contains('now') && !playingAll;
    if (mode === 'read') { readOne(k, { el }); return; }
    stopAll(); hideSheet();
    if (same) return;  // 正读着这句，再点就停
    const my = run; mark(el);
    await say(k);
    if (my === run) mark(null);
  }

  const prevPage = p => { for (let q = p - 1; q >= 1; q--) if (spotKeys([q]).length) return q; return 0; };
  const nextPage = p => { for (let q = p + 1; q <= TOTAL; q++) if (spotKeys([q]).length) return q; return 0; };  // 后面第一张有句子的
  /* 听整页：从这两页第一句读到最后，读到哪亮哪 */
  async function playPage() {
    stopAll(); hideSheet(); const my = run; playingAll = true; mode = 'play'; renderOpts();
    await bk.settled(); if (my !== run) return;  // 正翻着：翻到了再读
    if (!spotKeys(ps()).length) {  // 这里没有能读的（封面、空页）：翻到后面第一处有的
      const p = nextPage(ps().at(-1));
      if (!p) { stopAll(); return; }
      await turnTo(p, { keepRun: true }); if (my !== run) return;
    }
    let from = ps()[0];  // 从哪页起还没读
    for (;;) {
      // 中途转屏也接得上：眼前没读过的页接着读，读到哪页就保证那页在眼前
      const pages = ps().filter(p => p >= from);
      for (const p of pages) for (const [i, k] of spotKeys([p]).entries()) {
        reading = p;
        if (!ps().includes(p)) await turnTo(p, { keepRun: true });
        if (my !== run) return;
        mark(bk.page(p).querySelectorAll('.spot:not(.link)')[i]);
        if (!await say(k)) { if (my === run) stopAll(); return; }  // 没网放不出来：停下，不一句句空跳
        if (my !== run) return;
        await wait(slow ? 700 : 450);
        if (my !== run) return;
      }
      from = (pages.at(-1) ?? from - 1) + 1;
      if (ps().some(p => p >= from)) continue;
      const p = nextPage(from - 1);  // 没有句子的页直接跳过
      if (!autoTurn || !p) break;
      reading = from = p;
      await turnTo(from, { keepRun: true });
      await wait(250);
      if (my !== run) return;
    }
    stopAll();
  }

  /* 跟读：听原声 → 叮 → 孩子读 → 打分，结果在底部大字条 */
  // now：不放原声直接读（面板里点话筒）
  async function readOne(k, { now = false, el = spotEl(k) } = {}) {
    stopAll(); const my = run, info = lineInfo(k);
    sheetSpot = el;
    const hide = cover && !!el && !el.matches('.word, .open');  // 遮着的：不放原声，面板里也不露字
    if (!now || !hide) secret = hide ? k : null;
    const blind = () => secret === k;
    openSheet(k, { state: now || hide ? 'wait' : 'listen' });
    mark(el);
    if (!now && !hide) {
      if (!await say(k, { slow: lastScore[k] < 60 })) { if (my === run) { mark(null); openSheet(k, { state: 'idle' }); } return; }
      if (my !== run) return;
      openSheet(k, { state: 'wait' });
    }
    asr.load().catch(() => {});
    // 先要好麦克风再“叮”，别叮完才弹授权框
    audioCtx();
    const t = setTimeout(() => { if (my === run) openSheet(k, { state: 'ask' }); }, 250);
    await prepareMic(); clearTimeout(t); if (my !== run) return;
    await sound.cue(); if (my !== run) return;
    let r0;
    try {
      r0 = await recordAsking({ text: info.en, onLevel: v => sheet.el.style.setProperty('--lv', 1 + v * 0.6) }, () => { if (my === run) openSheet(k, { state: 'ask' }); });
    } catch (e) { if (my !== run) return; openSheet(k, { state: 'idle', note: micErrorMsg(e) }); return; }
    if (my !== run) { r0.stop(); return; }  // 等麦克风授权时孩子已经点了别处
    rec = r0;
    openSheet(k, { state: 'rec' });
    const r = await rec.finished; rec = null;
    sheet.el.style.removeProperty('--lv');
    if (my !== run) return;
    if (r.slip) { openSheet(k, { state: 'idle', note: '' }); return; }
    if (!r.silent) takes[k] = r;
    if (!r.res) { busy = my; openSheet(k, { state: 'busy' }); }  // 边读边认时多半已经有分了，不用等
    try {
      const res = await r.score();
      if (busy === my) busy = 0;
      if (res.silent) { if (takes[k] === r) delete takes[k]; if (my === run && !closed) openSheet(k, { state: 'idle', note: noVoiceMsg }); return; }
      if (my === run || !takes[k]) takes[k] = r;
      // 分数总是记下：等打分时点了别的句子，也不白读
      const before = store.best('r:' + k);
      if (blind()) store.record('c:' + k, res.score);
      store.record('r:' + k, res.score);
      lastScore[k] = res.score;
      if (closed) return;
      el?.classList.add('open');
      refreshBadges();
      if (my !== run) return;
      secret = null;
      sound.ding(res.score >= 60);
      openSheet(k, { state: 'done', res, better: before != null && res.score > before });
    } catch { if (busy === my) busy = 0; if (my !== run || closed) return; openSheet(k, { state: 'idle', note: asrErrorMsg() }); }
  }

  // 只动成绩变了的那个气泡：新得的、变多的星星弹一下
  function refreshBadges() {
    spots().forEach(b => {
      const best = store.best('r:' + b.dataset.k);
      if (best == null) return;
      const old = b.querySelector('.badge'), html = badgeHtml(best);
      if ((old?.outerHTML ?? '') === html) return;
      old?.remove();
      b.insertAdjacentHTML('beforeend', html);
      if (html) pop(b.querySelector('.badge'));
    });
    pageStars();
  }

  function openSheet(k, { state, res, note, better }) {
    const info = lineInfo(k), ws = splitWords(info.en);
    sheetKey = k;
    sheet.show('line:' + k, `
      <div class="sline">${info.word ? `<span class="spic">${picHtml(info.word.pic)}</span>` : info.who ? avatar(info.who) : ''}
        <div class="stext"><div class="big en" lang="en">${ws.map((w, i) => `<span class="w" style="--i:${Math.min(i, 8)}">${esc(w.show)}</span>`).join(' ')}</div><div class="guess" aria-hidden="true">试着背出来</div><div class="zh">${esc(info.cn)}</div></div></div>
      <div class="sctrl">
        <div class="sbtns"><button class="sbtn" id="so"><span class="c">${icon('speaker')}</span>听原声</button>
        <button class="mic" id="sm"><span class="ring"></span><span class="c"></span><span class="lab"></span></button>
        <button class="sbtn" id="sy" disabled><span class="c">${icon('ear')}</span>听我读的</button></div>
        <div class="sres" aria-live="polite"></div>
      </div>`, body => {
      const q = id => body.querySelector(id);
      const on = (id, p) => { const b = q(id); b.classList.add('on'); return p.finally(() => b.classList.remove('on')); };
      // 正在打分时也能听：只停声音，分照打
      const hush = () => { if (isBusy()) { sound.stop(); playing?.stop(); playing = null; mark(null); } else { stopAll(); sync(k, 'idle'); } };
      const listen = async () => {
        const again = q('#so').classList.contains('on');
        hush(); if (again) return;
        secret = null; showText(k);  // 听了原声就不算背，字也露出来
        const my = run; mark(sheetSpot);
        await on('#so', say(k, { slow: lastScore[k] < 60 }));
        if (my === run) mark(null);
      };
      q('#so').onclick = listen;
      q('.big').onclick = listen;
      q('#sy').onclick = () => {
        if (rec || !takes[k]) return;
        const again = !!playing;
        hush(); if (again) return;
        const p = playing = playSamples(takes[k].samples, takes[k].rate);
        on('#sy', p.ended).then(() => { if (playing === p) playing = null; });
      };
      q('#sm').onclick = () => { if (rec) rec.stop(); else if (!isBusy()) readOne(k, { now: true, el: sheetSpot?.isConnected ? sheetSpot : spotEl(k) }); };
    });
    sync(k, state, { res, note, better });
    liftBook();
  }
  const showText = k => sheet.body.classList.toggle('secret', secret === k);
  // 右边那一格：提示或结果，内容变了才换
  let resNo = 0;
  function setRes(key, html) {
    const box = sheet.body.querySelector('.sres');
    if (box.dataset.k === key) return box;
    box.dataset.k = key;
    change(box, html, 0);
    return box;
  }
  const noteHtml = t => t ? `<div class="tip">${esc(t)}</div>` : '';
  // 打分还没准备好时说一声：第一次要下多少、没网怎么办
  const packNote = () => {
    const a = asr.state;
    return a.phase === 'error' ? asrErrorMsg() : a.phase === 'loading' && a.total && a.loaded < a.total ? `第一次打分要下载约 80MB，只下一次：${Math.round(a.loaded / a.total * 100)}%` : '';
  };
  // 面板里随状态变的部分：麦克风按钮、词的颜色、星星和分数
  let sheetState = '';
  function sync(k, state, { res, note, better } = {}) {
    const body = sheet.body, m = body.querySelector('#sm');
    if (!m || sheetKey !== k) return;
    sheetState = state;
    const scored = !!body.querySelector('.sres .score');
    showText(k);
    ['rec', 'busy', 'listen'].forEach(c => m.classList.toggle(c, state === c));
    swap(m.querySelector('.c'), icon({ rec: 'stop', busy: 'spin' }[state] || 'mic'), { s: 0.6 });
    swap(m.querySelector('.lab'), { listen: '点我直接读', wait: '准备录音…', ask: '请点“允许”', rec: '大声读吧', busy: busyText(), idle: scored ? '再读一遍' : '点我读', done: '再读一遍' }[state]);
    body.querySelector('#so').classList.toggle('on', state === 'listen');
    body.querySelector('#sy').disabled = !takes[k];
    if (state !== 'idle' && state !== 'done') {  // 新的一遍：上一遍的颜色退场
      body.querySelectorAll('.big .w').forEach(w => w.classList.remove('good', 'ok', 'bad'));
    }
    if (!res) {
      const t = note ?? (state === 'rec' ? '说完会自动打分' : state === 'ask' ? '请爸爸妈妈点“允许”，才能录音' : state === 'idle' && scored ? null : packNote());
      if (t !== null) setRes('t:' + t, noteHtml(t));
      return;
    }
    let ok = false, bad = false;
    body.querySelectorAll('.big .w').forEach((w, i) => { const l = res.words[i]?.level; if (l) w.classList.add(l); ok ||= l === 'ok'; bad ||= l === 'bad'; });
    const s = starsOf(res.score);
    const praise = s < 3 && (bad || ok) ? ['慢慢来，', '快读对啦，', '读得不错，'][s] + (bad ? '红色的词再听听' : '橙色的词可以更准') : pick(PRAISE[s]);
    const box = setRes('r:' + ++resNo, `<span class="st"></span><div class="praise">${better ? '超过上次啦！' : ''}${esc(praise)}</div><div class="score ${levelOf(res.score)}"><span class="num" aria-hidden="true"></span> 分<span class="sr">${res.score} 分</span></div>${s < 3 && res.heard ? `<div class="heard en" lang="en">刚才听成：${esc(res.heard)}</div>` : ''}<button class="btn ${res.score >= 60 ? 'main' : ''} nextline"><span class="tx"></span>${icon('next')}</button>`);
    box.querySelector('.nextline').onclick = goNext; nextLabel();
    setStars(box.querySelector('.st'), s, 'res', 0);
    countTo(box.querySelector('.num'), res.score);
  }
  // 读完这句，接着读书页上的下一句；眼前的读完了，翻到后面第一张有句子的接着读；全书最后一句就没有“下一句”
  const nextSpot = () => { const a = spots().filter(b => !b.matches('.link')); return sheetSpot && a[a.indexOf(sheetSpot) + 1]; };
  function nextLabel() {
    const b = sheet.body.querySelector('.nextline'); if (!b) return;
    const el = nextSpot(), p = !el && nextPage(ps().at(-1));
    b.hidden = !el && !p;
    swap(b.querySelector('.tx'), el ? '下一句' : '翻页接着读');
  }
  async function goNext() {
    const el = nextSpot();
    if (el) { readOne(el.dataset.k, { el }); return; }
    const p = nextPage(ps().at(-1));
    if (!p) return;
    stopAll(); hideSheet(); const my = run;
    await turnTo(p, { keepRun: true });
    if (my !== run) return;
    const first = bk.page(p).querySelector('.spot:not(.link)');
    if (first) readOne(first.dataset.k, { el: first });
  }
  // 下载进度直接跳数；说明跟着变
  const offAsr = asr.onState(() => {
    if (!sheetKey || !sheet.body.querySelector('#sm')) return;
    if (isBusy()) swap(sheet.body.querySelector('#sm .lab'), busyText(), { jump: true });
    const box = sheet.body.querySelector('.sres');
    if (!['busy', 'listen', 'wait'].includes(sheetState) || box.querySelector('.score')) return;
    const t = packNote(); box.dataset.k = 't:' + t;
    if (box.firstElementChild?.matches('.tip') && t) box.firstElementChild.textContent = t; else box.innerHTML = noteHtml(t);
  });
  function hideSheet() {
    sheetKey = sheetSpot = secret = null; sheet.hide();
    if (mode === 'act') { mode = 'tap'; renderOpts(); }  // 面板收了，表演就结束了
  }

  /* 表演：选一段对话和角色，别人的话自动说，轮到孩子时气泡闪，录完最后连起来听 */
  function pickRole() {
    stopAll();
    const ds = dialogs(), two = ps().length > 1;
    sheetKey = sheetSpot = null;
    // 只有一段就不用说是哪段；有两段，说清在左页还是右页
    const where = d => two && d.pages.length === 1 ? (d.pages[0] === ps()[0] ? '左页 · ' : '右页 · ') : '';
    sheet.show('roles:' + n, `${ds.map((d, i) => `<div class="role-row">${ds.length > 1 ? `<span class="lesson en">${where(d)}${esc(d.les.title)}</span>` : ''}
        <div class="roles">${d.who.map(w => `<button class="role" data-d="${i}" data-w="${esc(w)}">${avatar(w)}<span class="en">${esc(w)}</span>${cast(w).label ? `<small>${esc(cast(w).label)}</small>` : ''}</button>`).join('')}</div></div>`).join('')}
      <p class="tip">选一个角色，听到“叮”就轮到你说</p>`,
      body => body.querySelectorAll('.role').forEach(b => b.onclick = () => act(ds[+b.dataset.d].les, b.dataset.w)));
  }
  // 某一句在哪一页、在哪个气泡里（优先当前这两页）
  const idsWith = k => (p) => (pageOf(p)?.spots || []).map(spotId).filter(id => id.split('+').includes(k));
  const pageWith = k => ps().find(p => idsWith(k)(p).length) || (book.pages.findIndex((_, i) => idsWith(k)(i + 1).length) + 1);
  const spotOf = k => ps().flatMap(p => idsWith(k)(p))[0] || null;
  async function act(les, me) {
    stopAll({ keepAct: true }); const my = run;
    setActing(true);
    const lines = les.lines.map((l, i) => ({ ...l, k: `${les.id}-${i}` }));
    const mine = {};
    sheet.show('act:' + les.id + me, `<div class="act-st">${avatar(me)}<b class="en">${esc(me)}</b><span class="say" role="status"></span><button class="btn donebtn" hidden><i class="lvl" aria-hidden="true"></i>说完了</button></div><div class="act-line" hidden></div><div class="act-go" hidden><button class="btn main" id="rp"><span class="ic"></span><span class="tx"></span></button><button class="btn" id="ra">${icon('redo')}再来一遍</button></div>`);
    // 再来一遍时面板是同一个：按钮每次都接到这一轮的录音上
    const $s = q => sheet.body.querySelector(q), rp = $s('#rp'), done = $s('.donebtn'), text = $s('.act-line');
    const status = t => swap($s('.say'), t, { dy: 6 });
    const grow = (el, hide) => { if (el.hidden !== hide) sheet.grow(() => { el.hidden = hide; }); };
    const rpState = on => { swap(rp.querySelector('.ic'), icon(on ? 'stop' : 'ear'), { s: 0.6 }); swap(rp.querySelector('.tx'), on ? '停下' : '听完整表演'); status(on ? '正在听表演…' : '演完啦！'); };
    const myTurn = on => { done.hidden = !on; if (on) enter(done, { s: 0.9 }); };
    rp.hidden = false;
    let rerun = 0;
    rp.onclick = async () => {
      if (rerun && rerun === run) { stopAll({ keepAct: true }); rpState(false); return; }
      const p = replay(lines, mine, me);
      const now = rerun = run;
      rpState(true);
      await p;
      if (acting && !performing && (run === now || run === now + 1) && sheet.open) rpState(false);
    };
    $s('#ra').onclick = () => act(les, me);
    done.onclick = () => rec?.stop();
    myTurn(false); grow($s('.act-go'), true); grow(text, true);
    let miss = 0;
    const focus = sid => { mark(sid); sheetKey = sid; sheetSpot = spotEl(sid) || null; liftBook(); };
    for (let j = 0; j < lines.length; j++) {
      const ln = lines[j];
      if (my !== run) return;
      const pg = pageWith(ln.k);
      if (pg && !ps().includes(pg)) { await turnTo(pg, { keepRun: true }); await wait(150); if (my !== run) return; }
      const sid = spotOf(ln.k); focus(sid);
      // 书上没有这句的气泡：把这句写在面板里
      if (!sid) text.textContent = `${ln.en}　${ln.cn}`;
      grow(text, !!sid);
      if (ln.who !== me) { status('听别人说…'); if (!await sound.play(ln.k)) { if (my === run) { stopAll(); hideSheet(); } return; } if (my !== run) return; await wait(350); continue; }
      const el = sid && spotEl(sid);
      el?.classList.add('myturn'); status('轮到你了，大声说！');
      await sound.cue(); if (my !== run) return;
      let r0;
      try { r0 = await recordAsking({ text: ln.en, onLevel: v => done.style.setProperty('--lv', 1 + v * 1.4) }, () => { if (my === run) status('请爸爸妈妈点“允许”'); }); } catch (e) { if (my !== run) return; stopAll(); hideSheet(); toast(micErrorMsg(e), 5000); return; }
      if (my !== run) { r0.stop(); return; }
      rec = r0; status('轮到你了，大声说！'); myTurn(true);
      const r = await rec.finished; rec = null; el?.classList.remove('myturn'); mark(null);
      if (my !== run) return;
      myTurn(false);
      // 没听到再来一次；还没听到就带读一遍，接着往下演，不卡在这句
      if (asr.state.phase === 'ready' ? (await r.score().catch(() => r)).silent : r.silent) {
        if (my !== run) return;
        if (++miss < 2) { status('没听到声音，再来一次'); await wait(900); j--; continue; }
        miss = 0; status('我先带你读一遍'); mark(sid); if (!await sound.play(ln.k)) { if (my === run) { stopAll(); hideSheet(); } return; } if (my !== run) return; await wait(300); continue;
      }
      if (my !== run) return;
      miss = 0;
      mine[ln.k] = r;
      r.score().then(res => {
        if (res.silent) return;
        store.record('o:' + ln.k, res.score);
        if (sid === ln.k) store.record('r:' + ln.k, res.score);  // 气泡就是这一句时，书页上的星星也算
        if (!closed) refreshBadges();
      }).catch(() => {});
    }
    if (my !== run) return;
    mark(null); performing = false;
    grow(text, true);
    rpState(false);
    rp.hidden = !Object.keys(mine).length;
    grow($s('.act-go'), false);
    [...$s('.act-go').children].forEach((x, i) => enter(x, { dy: 8, delay: i * ms('step') }));
  }
  async function replay(lines, mine, me) {
    stopAll({ keepAct: true }); const my = run;
    for (const ln of lines) {
      if (my !== run) return;
      const pg = pageWith(ln.k);
      if (pg && !ps().includes(pg)) { await turnTo(pg, { keepRun: true }); await wait(150); if (my !== run) return; }
      const sid = spotOf(ln.k); mark(sid); sheetKey = sid; sheetSpot = spotEl(sid) || null; liftBook();
      if (ln.who === me && mine[ln.k]) { playing = playSamples(mine[ln.k].samples, mine[ln.k].rate); await playing.ended; if (my !== run) return; playing = null; }
      else if (!await sound.play(ln.k)) { if (my === run) stopAll({ keepAct: true }); return; }
      await wait(300);
    }
    if (my === run) { run++; mark(null); }
  }

  /* 翻页：箭头、拖页码条、键盘；左右拖书页见 js/book3d.js */
  const step = d => { const i = bk.idxOf(n) + d, p = bk.pagesAt(i)[0]; if (p) turnTo(p); };
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  // 拖页码条：页码立刻跟着变，书页等那一页解好了再换上，只换最后停的那页
  // 听着整页时拖：先不出声，松手后从停下的那页接着听
  let lastScrub = Promise.resolve(), picks = 0;
  slider.oninput = () => {
    if (playingAll || resume) { stopAll(); held = true; mode = 'play'; renderOpts(); }
    picks++;
    lastScrub = scrubTo(+slider.value, ++scrub);
  };
  async function scrubTo(to, my) {
    const pages = spreadOf(to);
    $('#plabel').textContent = pageLabel(pages);
    slider.setAttribute('aria-valuetext', pageLabel(pages));
    await Promise.race([Promise.all(pages.map(p => pageUrl(p).catch(() => {}))), wait(600)]);
    if (my !== scrub || closed || spreadOf(to)[0] === n) return;
    const keep = slider.value, h = held;
    turnTo(to, { instant: true, quiet: true });
    held = h; slider.value = keep;
  }
  slider.onchange = async () => {
    const at = picks;
    await lastScrub;
    if (closed || at !== picks) return;  // 又选了别的页：由那一次来接着听
    slider.value = n;
    if (held && mode === 'play') { held = false; playPage(); }
  };
  const onKey = e => {
    if (e.target.closest?.('input')) return;  // 焦点在页码条上时，方向键归页码条
    if (acting && e.key !== 'Escape') return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'Escape' && sheet.open && !e.repeat) guard(() => { stopAll(); hideSheet(); }, 'close');
  };
  addEventListener('keydown', onKey);
  function setMode(m) {
    mode = m; if (m === 'tap' || m === 'read') store.set('mode', m);
    renderOpts();
  }
  // 点一种用法就开始；正用着的再点一次就退回点读
  app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => guard(async () => {
    const m = b.dataset.m, off = m === mode;
    stopAll(); hideSheet();
    if (off) { setMode('tap'); return; }
    if (m === 'play') { playPage(); return; }
    setMode(m);
    if (m === 'read') {
      asr.load().catch(() => {}); prepareMic();
      if (!spotKeys(ps()).length) {  // 这里没有能读的：翻到有的那页
        const p = nextPage(ps().at(-1)) || prevPage(n);
        toast('这一页没有要读的，翻到有的那页啦', 2600);
        await turnTo(p, { keepRun: true });
        if (mode !== 'read' || closed) return;
      }
      curPages().forEach(hintPage); readHint();
    }
    if (m === 'act') {
      asr.load().catch(() => {}); prepareMic();
      if (!dialogs().length) {  // 这一页没有对话：翻到最近一段能演的
        const p = nearestDialog();
        toast('这一页没有对话，翻到最近的一段', 2600);
        await turnTo(p, { keepRun: true });
        if (mode !== 'act' || closed) return;
      }
      pickRole();
    }
  }, b.dataset.m));
  $('.rbtn.back').onclick = e => {
    if (!acting) return;
    e.preventDefault();
    guard(() => { stopAll(); hideSheet(); setTimeout(() => { location.hash = '#'; }, 60); }, 'home');
  };
  const onPop = () => {
    if (closed || !padded) return;  // 没垫过（平常的跳页）不管
    padded = false;
    const back = acting && history.state?.acting !== padId;
    if (location.hash !== '#p' + n) history.replaceState(history.state, '', '#p' + n);  // 垫的那层退掉了，地址还是眼前这页
    if (back) guard(() => { stopAll(); hideSheet(); }, 'back');
    if (back && acting) pad();
  };
  addEventListener('popstate', onPop);
  // 能表演的页里离眼前最近的一页（一样近先往后）
  const nearestDialog = () => PLAYS.map(x => x.pages[0]).sort((x, y) => Math.abs(x - n - .1) - Math.abs(y - n - .1))[0];
  // 头一回进跟读，说一句怎么用
  function readHint() {
    if (store.get('readtold', false)) return;
    store.set('readtold', true);
    toast('点一句话，听完跟着读，读完就有分', 3600);
  }
  // 切走了（接电话、换到别的软件）：不再放、不再录，回来还是原来的样子
  const onHide = () => {
    if (!document.hidden || isBusy()) return;  // 已经录完、正在打分的让它打完
    const k = sheetKey, line = k && sheet.kind?.startsWith('line:');
    if (performing) { stopAll(); hideSheet(); } else if (acting) stopAll({ keepAct: true }); else { stopAll(); if (line) sync(k, 'idle'); }
  };
  document.addEventListener('visibilitychange', onHide);
  const onOnline = () => spread.querySelectorAll('.page.fail').forEach(el => loadImg(el, +el.dataset.p));
  addEventListener('online', onOnline);

  onLeave(() => { closed = true; stopAll(); offAsr(); ro.disconnect(); sheet.dispose(); bk.dispose(); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide); removeEventListener('online', onOnline); removeEventListener('popstate', onPop); sound.setRate(1); });
  sound.setRate(slow ? 0.75 : 1);
  bk.layout(twoUp(), n);
  n = ps()[0];
  chrome();
  bk.go(bk.idxOf(n), { instant: true });
  if (mode === 'read') asr.load().catch(() => {});
  // 先下眼前的，再下整本和全部读音
  setTimeout(() => prefetchAll([...new Set([...ps(), ...book.pages.map((_, i) => i + 1)])].map(pageFile).concat(audioKeys().map(k => `audio/${k}.mp3`))), 4000);
  return { root, book: spread, lift: $('#lift'), go: p => { if (spreadOf(Math.min(TOTAL, Math.max(1, p)))[0] !== n) turnTo(p); } };
}
