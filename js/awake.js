// 在听、在读、在点的时候不让屏幕自己熄掉；三分钟没动静就放开
let lock = null, timer = 0, until = 0;
async function hold() {
  if (lock || document.hidden || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } catch {}
}
export function awake() {
  until = Date.now() + 180000;
  hold();
  if (!timer) timer = setInterval(() => { if (Date.now() > until) { clearInterval(timer); timer = 0; lock?.release().catch(() => {}); } }, 10000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() < until) hold(); });
addEventListener('pointerdown', awake, { passive: true });
