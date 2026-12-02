// 底部面板：从底边滑上来、收回去；能按住上边往下拖着收，动到一半再拖、再开都接得上
import { change, flipY, reduced } from './motion.js';

// onMove(下拉了多少, 要不要立刻到位)：面板高低变了，书跟着动
export function makeSheet(el, { icon, onClose, onMove }) {
  el.innerHTML = `<div class="grab" aria-hidden="true"></div><button class="rbtn x" aria-label="收起">${icon('down')}</button><div class="sbody"></div>`;
  const body = el.querySelector('.sbody'), x = el.querySelector('.x');
  let open = false, kind = null, drag = null;
  const scrolls = () => body.scrollHeight > body.clientHeight + 1;
  // 正在滑着换高度时又来了新动作：先停在眼前，别让旧动画盖住
  const still = () => el.getAnimations().forEach(a => { if (!(a instanceof CSSTransition)) a.cancel(); });
  const setOpen = on => {
    still(); drag = null; el.classList.remove('dragging'); if (!on) el.style.transform = '';
    open = on; el.inert = !on; el.classList.toggle('open', on);
    document.body.classList.toggle('has-sheet', on);
    onMove?.(0, false);
  };
  el.inert = true;
  const ro = new ResizeObserver(() => { document.body.style.setProperty('--sheet-h', el.offsetHeight + 'px'); body.style.touchAction = scrolls() ? 'pan-y' : 'none'; if (open && !drag?.on) onMove?.(0, false); });
  ro.observe(el);
  x.onclick = () => onClose();

  // 拖着收：只认上边那一条（面板里的按钮照常点）
  const yNow = () => new DOMMatrix(getComputedStyle(el).transform).m42;
  el.addEventListener('pointerdown', e => {
    if (!open || drag || !e.isPrimary || e.button || e.target.closest('button') || (body.contains(e.target) && scrolls() && body.scrollTop > 0)) return;
    drag = { inBody: body.contains(e.target) && scrolls(), id: e.pointerId, y: e.clientY, base: 0, on: false, still: reduced(), lastY: e.clientY, lastT: e.timeStamp, v: 0 };
  });
  el.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on && !e.buttons) { drag = null; return; }  // 鼠标在别处松开了
    const dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) < 8) return;
      if (drag.inBody && (dy < 0 || body.scrollTop > 0)) { drag = null; return; }  // 往上是滚内容，滚到顶再往下拉才是收
      drag.on = true; drag.y = e.clientY; drag.base = yNow(); still(); el.setPointerCapture(e.pointerId);
      if (!drag.still) { el.style.transform = `translateY(${drag.base}px)`; el.classList.add('dragging'); }  // 正在滑也从眼前的位置接手
      return;
    }
    const dt = e.timeStamp - drag.lastT;
    if (dt > 0) drag.v = drag.v * 0.4 + ((e.clientY - drag.lastY) / dt) * 0.6;
    drag.lastY = e.clientY; drag.lastT = e.timeStamp;
    if (drag.still) return;
    const y = drag.base + dy;
    const ty = y > 0 ? y : y * 0.2;
    el.style.transform = `translateY(${ty}px)`;
    onMove?.(Math.max(0, ty), true);
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.on) return;
    const y = d.base + e.clientY - d.y, v = e.timeStamp - d.lastT > 80 ? 0 : d.v;
    el.classList.remove('dragging');
    const away = e.type === 'pointerup' && (v > 0.5 || (v > -0.2 && y > Math.min(90, el.offsetHeight * 0.35)));
    void el.offsetHeight;  // 交回给过渡：从手指松开的位置接着走
    el.classList.toggle('flung', away && v > 0.9);  // 甩得快就收得快
    if (away) onClose();
    if (open) { el.style.transform = ''; onMove?.(0, false); }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);

  return {
    el, body,
    get open() { return open; },
    get kind() { return kind; },
    // 同一种内容（kind 相同）只更新里面的字，不重画；不同内容才换
    show(k, html, bind) {
      if (kind !== k || !body.childNodes.length) {
        if (open) flipY([el], () => change(body, html, 0)); else { body._ghost?.remove(); body.innerHTML = html; }
        kind = k; bind?.(body); body.scrollTop = 0;
      }
      if (!open) setOpen(true);
    },
    // 内容变高变矮：整块滑过去，不突然一跳
    grow(mutate) { flipY([el], mutate); onMove?.(0, false); },
    hide() { if (!open) return; kind = null; setOpen(false); },
    dispose() { drag = null; ro.disconnect(); document.body.classList.remove('has-sheet'); },
    rect() { return { top: innerHeight - el.offsetHeight }; },
  };
}
