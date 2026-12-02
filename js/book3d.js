// 翻书：书页跟着手指翻，松手按手的速度翻过去或落回来；翻到一半再点、再拖都接着走。
// 整本书的位置只有一个数 pos（第几个摊开面，可以是小数），每帧按它摆每一页，所以随时能打断。
// 两页摊开时右页绕书脊翻成左页；一页时当前页滑走、露出下面那页。
import { spring, reduced, animate } from './motion.js';

const RATIO = 1414 / 2000;
export function makeBook(stage, book, { total, build, onTurn, onSettle, canDrag = () => true }) {
  let two = false, pw = 0, ph = 0, pos = 0, target = 0, live = null, alias = null, queued = null, waiters = [];
  const pool = new Map();  // 页码 → 元素
  const maxIdx = () => two ? Math.floor(total / 2) : total - 1;
  const idxOf = n => two ? Math.floor(n / 2) : n - 1;
  const pagesAt = i => i < 0 || i > maxIdx() ? [] : two ? (i === 0 ? [1] : [2 * i, 2 * i + 1].filter(p => p <= total)) : [i + 1];
  const real = i => alias && alias.at === i ? alias.to : i;
  const shiftOf = i => two && i <= 0 ? -pw / 2 : 0;  // 封面只有右边一页：摆到正中

  function page(n) {
    let el = pool.get(n);
    if (!el) { el = build(n); pool.set(n, el); book.append(el); place(el, n); }
    return el;
  }
  function place(el, n) {
    const right = two && n % 2 === 1;
    el.style.left = right ? pw + 'px' : '0';
    el.style.transformOrigin = two ? (right ? '0 50%' : '100% 50%') : '50% 50%';
    el.classList.toggle('lp', two && !right); el.classList.toggle('rp', right && n > 1);
  }
  const set = (el, tf, z, shade) => {
    el.style.transform = tf; el.style.zIndex = z; el.style.visibility = 'visible';
    el._shade.style.opacity = shade;
  };
  // 翻过一面手指要走多远：两页时从书边到书边；一页时书页走多远手指就走多远
  const span = () => two ? 2 * pw : (stage.clientWidth + pw) / 2 + 24;
  // 两页时书页边缘要正好在手指下面：翻过的角度和手指走的距离互相换算（一页时就是一比一）
  const toAngle = x => { if (!two) return x; const k = Math.floor(x); return k + Math.acos(1 - 2 * (x - k)) / Math.PI; };
  const toFinger = p => { if (!two) return p; const k = Math.floor(p); return k + (1 - Math.cos((p - k) * Math.PI)) / 2; };
  const rubber = o => 0.22 * o / (0.5 + Math.abs(o));  // 到头了：越拉越拉不动
  function paint() {
    const m = maxIdx(), over = pos < 0 ? pos : pos > m ? pos - m : 0;
    // 远跳途中只在起点和终点之间画，甩得再快也不露出中间的页
    const p = alias ? Math.max(Math.min(alias.from, alias.at), Math.min(Math.max(alias.from, alias.at), pos)) : Math.max(0, Math.min(m, pos));
    const k = Math.min(Math.floor(p), m), d = p - k;
    const A = pagesAt(real(k)), B = d > 0 ? pagesAt(real(k + 1)) : [];
    const f = d;
    const s = shiftOf(real(k)) + (shiftOf(real(k + 1)) - shiftOf(real(k))) * d;
    book.style.transform = `translateX(${s - rubber(over) * pw}px)`;
    const shown = new Set();
    const use = (n, ...a) => { shown.add(n); set(page(n), ...a); };
    if (d <= 0) A.forEach(n => use(n, 'none', 1, 0));
    else if (two) {
      const per = `perspective(${Math.round(ph * 5)}px) `;
      const lift = Math.sin(f * Math.PI) * 0.18;
      const aL = A.find(n => n % 2 === 0), aR = A.find(n => n % 2 === 1), bL = B.find(n => n % 2 === 0), bR = B.find(n => n % 2 === 1);
      if (aL) use(aL, 'none', 1, f > 0.5 ? (f - 0.5) * 0.2 : 0);
      if (bR) use(bR, 'none', 1, f < 0.5 ? (0.5 - f) * 0.2 : 0);
      if (f < 0.5 && aR) use(aR, per + `rotateY(${-180 * f}deg)`, 3, lift);
      if (f >= 0.5 && bL) use(bL, per + `rotateY(${180 * (1 - f)}deg)`, 3, lift);
    } else {
      A.forEach(n => use(n, `translateX(${-d * span()}px)`, 3, 0));
      B.forEach(n => use(n, 'none', 1, (1 - d) * 0.18));
    }
    for (const [n, el] of pool) if (!shown.has(n)) el.style.visibility = 'hidden';
  }
  function cancel() { const r = live?.stop(); live = null; return r || { x: pos, v: 0 }; }
  function endAlias() { if (alias) { if (target === alias.at) pos = target = alias.to; alias = null; } }
  function settle() {
    live = null; endAlias();
    if (queued != null) { const q = queued; queued = null; pos = target; if (q !== target) { go(q); return; } }
    pos = target; paint();
    book.classList.remove('turning');
    // 前后各备一面，翻过去不用等；离得远的拿掉
    const keep = new Set([-1, 0, 1].flatMap(d => pagesAt(target + d)));
    keep.forEach(n => page(n));
    for (const [n, el] of pool) if (!keep.has(n)) { el.remove(); pool.delete(n); }
    paint();
    onSettle?.();
    release();
  }
  const goal = () => alias && target === alias.at ? alias.to : target;
  const release = () => waiters.splice(0).forEach(f => f());
  function dropDrag() { if (!g) return; const d = g; g = null; cancelAnimationFrame(d.raf); if (stage.hasPointerCapture(d.id)) stage.releasePointerCapture(d.id); }
  function run(to, v = 0) {
    target = to;
    dropDrag();
    const from = cancel();
    book.classList.add('turning');
    live = spring({ from: from.x, to, v: v || from.v, response: two ? 0.46 : 0.36, onUpdate: x => { pos = x; paint(); }, onDone: settle });
  }

  // 翻到第 idx 面；不相邻的（目录、页码）只翻一次就到
  function go(idx, { instant = false, v = 0 } = {}) {
    idx = Math.max(0, Math.min(maxIdx(), idx));
    const done = new Promise(r => waiters.push(r));
    dropDrag();
    if (!instant && !reduced()) {
      if (alias && idx === alias.to) { queued = null; run(alias.at, v); return done; }
      if (alias && idx === alias.from) { queued = null; run(idx, v); return done; }  // 远跳翻到一半又翻回来
      if (alias || live && Math.abs(idx - target) > 2) { queued = idx; return done; }  // 正翻着要去远处：翻完这一下接着翻
    }
    queued = null;
    const cur = goal();
    if (instant || reduced()) {
      cancel(); alias = null; queued = null; target = pos = idx; settle();
      if (idx !== cur && !instant) pagesAt(idx).forEach(n => animate(page(n), [{ opacity: 0 }, { opacity: 1 }], { t: 'press' }));
    } else if (Math.abs(idx - cur) > 2) {
      cancel(); pos = cur;
      const at = cur + Math.sign(idx - cur);
      alias = { at, to: idx, from: cur };
      target = at;
      run(at);
    } else run(idx, v);
    return done;
  }

  /* 跟手 */
  let g = null, dragged = false;
  stage.addEventListener('pointerdown', e => {
    dragged = false;
    if (!e.isPrimary || e.button || e.target.closest('.pgbtn') || g || !canDrag()) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, still: reduced(), lx: e.clientX, lt: e.timeStamp, v: 0 };
  });
  stage.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    if (!g.on && !e.buttons) { g = null; return; }  // 鼠标在别处松开了
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
      g.on = dragged = true; g.x = g.lx = e.clientX;
      stage.setPointerCapture(e.pointerId);
      if (!g.still) { g.base = toFinger(cancel().x); g.home = target; [g.lo, g.hi] = alias ? [Math.min(alias.from, alias.at), Math.max(alias.from, alias.at)] : [target - 1, target + 1]; book.classList.add('turning'); }
      return;
    }
    const dt = e.timeStamp - g.lt;
    if (dt > 0) g.v = g.v * 0.4 + ((e.clientX - g.lx) / dt) * 0.6;
    g.lx = e.clientX; g.lt = e.timeStamp;
    if (g.still) return;
    pos = toAngle(Math.max(g.lo, Math.min(g.hi, g.base - dx / span())));
    if (!g.raf) g.raf = requestAnimationFrame(() => { if (g) { g.raf = 0; paint(); } });
  });
  const up = e => {
    if (!g || e.pointerId !== g.id) return;
    const d = g; g = null; cancelAnimationFrame(d.raf);
    if (!d.on) return;
    const v = e.timeStamp - d.lt > 80 ? 0 : d.v;  // 停住再松手不算甩
    if (e.type !== 'pointerup') { if (d.still) release(); else run(d.home); return; }  // 系统收走了这次拖动：落回原处
    setTimeout(() => { dragged = false; }, 60);
    if (d.still) { const dx = e.clientX - d.x; const to = target - Math.sign(dx); if (Math.abs(dx) > 60 && to >= 0 && to <= maxIdx()) onTurn(to); else release(); return; }
    // 甩了一下：往甩的方向翻；慢慢放手：拖过三成就翻
    const want = v < -0.35 ? Math.floor(pos) + 1 : v > 0.35 ? Math.ceil(pos) - 1 : Math.abs(toFinger(pos) - d.home) > 0.3 ? d.home + Math.sign(pos - d.home) : d.home;
    const to = Math.max(0, d.lo, Math.min(maxIdx(), d.hi, want));
    const pv = -v * 1000 / span();
    if (to !== d.home) onTurn(real(to), pv); else run(to, pv);
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up); stage.addEventListener('lostpointercapture', up);
  // 拖过以后松手落在气泡上，不算点了气泡
  stage.addEventListener('click', e => { if (dragged && e.detail) { dragged = false; e.stopPropagation(); e.preventDefault(); } }, true);

  return {
    idxOf, pagesAt, page,
    get two() { return two; },
    get pages() { return pagesAt(queued ?? goal()); },
    get turning() { return !!live || !!g?.on; },
    get el() { return book; },
    go, run,
    settled: () => live || queued != null || g?.on ? new Promise(r => waiters.push(r)) : Promise.resolve(),
    loaded: n => pool.get(n),
    // 窗口变了：直接按新尺寸摆好，不做动画（拖窗口时要跟手）
    layout(isTwo, n) {
      const h = Math.max(50, Math.floor(Math.min(stage.clientHeight - 12, (stage.clientWidth - 8) / ((isTwo ? 2 : 1) * RATIO))));
      if (isTwo === two && h === ph) return false;
      const flip = isTwo !== two; two = isTwo; ph = h; pw = Math.round(h * RATIO);
      book.style.setProperty('--ph', ph + 'px'); book.style.setProperty('--pw', pw + 'px');
      book.style.width = (two ? 2 : 1) * pw + 'px'; book.style.height = ph + 'px';
      pool.forEach(place);
      if (flip) { cancel(); dropDrag(); alias = null; queued = null; target = pos = idxOf(n); settle(); } else paint();
      return flip;
    },
    dispose() { cancel(); dropDrag(); release(); },  // 等着翻完的都放行，由调用方看自己是不是还该继续
  };
}
