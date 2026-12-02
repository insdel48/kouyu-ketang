// 动效的唯一出口：曲线和时长在 css/app.css 的 :root 里定义，这里读同一份；别的模块不直接写时长、曲线，也不直接调 animate()。
//   press  按下、变色、悬停                 swap  原地换内容、出现、消失
//   move   从一处到另一处（面板、滑块、飞字、页面切换）  pop   得到星星、徽章（只有“拿到了”才用）
// 系统开了“减少动态效果”时：不做位移、缩放、翻转，只留很短的淡入淡出。
const rm = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => rm.matches;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const cache = {};
const tok = n => cache[n] ??= css(n);
export const ms = name => { const v = tok('--t-' + name); return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; };
const EASE = { in: '--e-in', out: '--e-out', move: '--e-move', pop: '--e-pop' };

// 播一段动画。元素不在页面上、或减少动态效果下没有透明度变化时，直接返回 null（等于瞬间完成）
export function animate(el, frames, { t = 'swap', e = 'out', delay = 0, fill = 'backwards' } = {}) {
  if (!el?.isConnected || !el.animate) return null;
  if (reduced()) {
    frames = frames.filter(f => 'opacity' in f).map(f => ({ opacity: f.opacity }));
    if (frames.length < 2) return null;
    delay = 0; t = 'press';
  }
  return el.animate(frames, { duration: ms(t), easing: tok(EASE[e]), delay, fill });
}
// 等动画结束；被取消也算结束（调用方再判断要不要继续）
export const finished = a => a ? a.finished.catch(() => {}) : Promise.resolve();

// 出现：从 (dx,dy) 轻轻到位
export function enter(el, { dx = 0, dy = 0, s = 1, t = 'swap', delay = 0 } = {}) {
  return animate(el, [{ opacity: 0, transform: `translate(${dx}px,${dy}px) scale(${s})` }, { opacity: 1, transform: 'none' }], { t, delay });
}
// 消失：播完再从页面拿掉
export async function exit(el, { dx = 0, dy = 0, s = 1, t = 'press', remove = true } = {}) {
  const from = getComputedStyle(el);
  const a = animate(el, [{ opacity: from.opacity, transform: from.transform }, { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(${s})` }], { t, e: 'in', fill: 'forwards' });
  await finished(a);
  if (remove) el.remove(); else a?.cancel();
}
// 拿到了：星星、徽章弹一下
export const pop = (el, delay = 0) => animate(el, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], { t: 'pop', e: 'pop', delay });
// 不对：左右晃一下
export function shake(el) {
  const f = [0, -7, 6, -4, 2, 0].map(x => ({ transform: `translateX(${x}px)` }));
  return animate(el, f, { t: 'move', e: 'out' });
}

const shown = new WeakMap();
// 换一小段内容（文字、图标）：旧的原地淡出，新的淡入；内容没变就不动
export function swap(el, html, { dx = 0, dy = 0, s = 1, jump = false } = {}) {
  if (!el || shown.get(el) === html) return;
  if (!shown.has(el) && (el.innerHTML === html || el.textContent === html)) { shown.set(el, html); return; }  // 本来就是这些，不动
  const first = !shown.has(el) && !el.childNodes.length;
  shown.set(el, html);
  el.querySelectorAll(':scope > .m-old').forEach(x => x.remove());
  const old = [...el.childNodes];
  const next = document.createElement('span'); next.className = 'm-new'; next.innerHTML = html;
  if (first || jump || !el.isConnected) { el.replaceChildren(next); return; }
  const gone = document.createElement('span'); gone.className = 'm-old'; gone.setAttribute('aria-hidden', 'true');
  gone.append(...old.flatMap(x => x.className === 'm-new' ? [...x.childNodes] : [x]));
  el.classList.add('m-swap');
  el.replaceChildren(next, gone);
  enter(next, { dx, dy, s });
  exit(gone, { dx: -dx, dy: -dy, s });
}

// 换一整块内容（一道题、一张卡、一步练习）：旧的往一边退，新的从另一边来；dir 1 往后，-1 往前，0 原地
export function change(box, html, dir = 1) {
  const fill = () => { if (typeof html === 'string') box.innerHTML = html; else box.replaceChildren(html); };
  box._ghost?.remove();
  for (const el of [...flights.keys()]) if (box.contains(el)) stopFly(el);
  if (!box.childNodes.length || !box.isConnected) return fill();
  // 旧内容搬到旁边一层里退场（不留在 box 里，免得查找时混在一起）
  const host = box.parentElement, ghost = document.createElement('div');
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  ghost.className = 'm-ghost ' + box.className; ghost.style.margin = 0; ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
  const a = box.getBoundingClientRect(), b = host.getBoundingClientRect();
  Object.assign(ghost.style, { left: a.left - b.left - host.clientLeft + 'px', top: a.top - b.top - host.clientTop + host.scrollTop + 'px', width: a.width + 'px' });
  // 还在进场就又换了：从眼前的样子退，不闪回
  const kid = box.firstElementChild, cs = kid && kid.getAnimations().length ? getComputedStyle(kid) : null;
  if (cs) ghost.style.opacity = cs.opacity;
  // 后面的东西跟着高度变化滑过去
  const after = []; for (let x = box.nextElementSibling; x; x = x.nextElementSibling) if (!x.classList.contains('m-ghost')) after.push(x);
  const swapIn = () => {
    ghost.append(...box.childNodes);
    ghost.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    fill();
  };
  if (after.length) flipY(after, swapIn); else swapIn();
  host.append(ghost); box._ghost = ghost;
  exit(ghost, { dx: -24 * dir });
  [...box.children].forEach(k => enter(k, { dx: 24 * dir, t: dir ? 'move' : 'swap' }));
}

// 一排东西里增减了几个：留下的滑到新位置
export function flipX(els, mutate) {
  const before = els.map(x => x.getBoundingClientRect().left);
  mutate();
  els.forEach((x, i) => {
    const d = x.isConnected ? before[i] - x.getBoundingClientRect().left : 0;
    if (Math.abs(d) > 1) animate(x, [{ transform: `translateX(${d}px)` }, { transform: 'none' }], { t: 'swap', e: 'move' });
  });
}

// 内容高度变了：让 el 从原来的位置滑到新位置（只动 transform，不逐帧重排）
export function flipY(els, mutate) {
  const before = els.map(x => x.getBoundingClientRect().top);
  mutate();
  els.forEach((x, i) => {
    const d = before[i] - x.getBoundingClientRect().top;
    if (Math.abs(d) > 1) animate(x, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], { t: 'move', e: 'move' });
  });
}

// 从一处飞到另一处（字母进格子、单词进句子）：飞的是副本，真身到位后才显出来
const flights = new Map();
// 这一格要换字、要拿掉了：在飞的副本立刻收走
export function stopFly(el) { flights.get(el)?.(); }
// 这一格的字眼下在哪儿（还在飞就是飞到的位置）
export const flyRect = el => (flights.get(el)?.ghost ?? el).getBoundingClientRect();
export async function fly(fromRect, el, size = parseFloat(getComputedStyle(el).fontSize)) {
  stopFly(el);
  if (reduced() || !fromRect || !el?.isConnected) { enter(el); return; }
  const to = el.getBoundingClientRect(), cs = getComputedStyle(el);
  const g = document.createElement('span'); g.className = 'm-fly'; g.textContent = el.textContent; g.setAttribute('aria-hidden', 'true');
  Object.assign(g.style, { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px', font: cs.font, lineHeight: to.height + 'px', color: cs.color });
  document.body.append(g);
  const dx = fromRect.left + fromRect.width / 2 - to.left - to.width / 2, dy = fromRect.top + fromRect.height / 2 - to.top - to.height / 2;
  const hide = el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ms('move'), fill: 'forwards' });
  const k = Math.min(1.6, Math.max(0.4, size / parseFloat(cs.fontSize)));  // 从小字长成大字
  const stop = () => { hide.cancel(); g.remove(); if (flights.get(el) === stop) flights.delete(el); };
  stop.ghost = g; flights.set(el, stop);
  await finished(animate(g, [{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, { transform: 'none' }], { t: 'move', e: 'move' }));
  stop();
}

const counts = new WeakMap();
// 数字从 from 数到 to；减少动态效果下直接到位
export function countTo(el, to, from = 0) {
  const my = counts.set(el, (counts.get(el) || 0) + 1).get(el);  // 又来了新的数，旧的不再走
  if (Math.abs(to - from) < 4 && from) { el.textContent = to; if (to !== from) pop(el); return; }
  if (reduced() || from === to || !el.isConnected) { el.textContent = to; return; }
  const t0 = performance.now(), d = ms('count');
  el.textContent = from;
  const step = now => {
    if (!el.isConnected || counts.get(el) !== my) return;
    const k = Math.min(1, (now - t0) / d);
    el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// 分段按钮里的滑块：跟着选中的那个按钮走
export function slideThumb(group) {
  let th = group.querySelector(':scope > .thumb');
  if (!th) { th = document.createElement('span'); th.className = 'thumb'; th.setAttribute('aria-hidden', 'true'); group.prepend(th); }
  const place = () => {
    const a = group.querySelector('.on'); if (!a) return;
    const W = group.clientWidth, H = group.clientHeight, l = a.offsetLeft, t = a.offsetTop;
    th.style.clipPath = `inset(${t}px ${W - l - a.offsetWidth}px ${H - t - a.offsetHeight}px ${l}px round ${getComputedStyle(a).borderRadius})`;
  };
  if (!group._thumb) {
    th.style.transition = 'none'; place(); void th.offsetWidth;
    group._thumb = new ResizeObserver(() => { th.style.transition = 'none'; place(); void th.offsetWidth; th.style.transition = ''; });
    group._thumb.observe(group);
    th.style.transition = '';
  } else place();
}

// 弹簧（临界阻尼，不来回弹）：跟手松开后带着手的速度滑到位，随时能停下、改目标接着走。按真实时间算，掉帧也不变形
export function spring({ from, to, v = 0, response = 0.4, onUpdate, onDone }) {
  const w = 2 * Math.PI / response, t0 = performance.now();
  const c1 = from - to, c2 = v + w * c1;
  let x = from, vel = v, raf = 0, live = true;
  const step = now => {
    if (!live) return;
    const t = Math.max(0, (now - t0) / 1000), k = Math.exp(-w * t);
    x = to + (c1 + c2 * t) * k;
    vel = (c2 - w * (c1 + c2 * t)) * k;
    if (Math.abs(x - to) < 0.0008 && Math.abs(vel) < 0.02) { live = false; onUpdate(to); onDone?.(); return; }
    onUpdate(x);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return { stop() { live = false; cancelAnimationFrame(raf); return { x, v: vel }; } };
}

// 页面之间切换：把旧页面整个搬到一层不可点的“影子”里退场，新页面照常画出来进场
export function ghostView(app) {
  document.querySelectorAll('.m-view').forEach(x => x.remove());
  if (!app.childNodes.length) return null;
  const y = scrollY, g = document.createElement('div');
  g.className = 'm-view'; g.inert = true; g.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('div'); inner.className = 'm-view-in'; inner.style.transform = `translateY(${-y}px)`;
  for (const el of [...flights.keys()]) if (app.contains(el)) stopFly(el);
  inner.append(...app.childNodes);
  inner.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
  g.append(inner); document.body.append(g);
  return g;
}
