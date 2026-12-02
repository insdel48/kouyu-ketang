import { awake } from './awake.js';
// 播放课文原声（mp3）。同一时间只放一个。
const el = new Audio();
el.preload = 'auto';
let token = 0, pending = null, cur = '', onFail = () => {};
export const setFail = f => { onFail = f; };
export const playing = key => !!pending && cur === key;
export let rate = 1;
export function setRate(r) { rate = r; el.playbackRate = r; }
// 停下时让正在等的播放立刻返回 false，调用方就知道被打断了
export function stop() { token++; el.pause(); pending?.(false); pending = null; }
// slow：这一次放慢（刚才没读准，带着慢慢读）
export function play(key, { slow = false } = {}) {
  stop(); awake(); cur = key;
  const my = token;
  el.src = `audio/${key}.mp3`;
  el.playbackRate = slow ? Math.min(rate, 0.75) : rate;
  return new Promise(res => {
    const end = () => { el.onended = el.onerror = null; if (pending === done) pending = null; res(my === token); };
    const done = ok => { el.onended = el.onerror = null; res(ok); };
    pending = done;
    // 没放出来（多半是没网又还没下过）：当作被打断，告诉孩子一声。换了下一句以后才到的失败不管
    // 浏览器不让没点过就出声（刚打开页面）：静静停下，不算出错
    const fail = e => { if (my !== token) return; stop(); if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') onFail(); };
    el.onended = end; el.onerror = () => fail();
    el.play().catch(fail);
  });
}
// 该你读了：短短一声，响完才开始录，不录进去
export async function cue() {
  try {
    const c = audioCtx(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.18);
  } catch {}
  await new Promise(r => setTimeout(r, 260));
}
// 用于提示音：答对/答错，WebAudio 合成，不占文件
import { audioCtx } from './rec.js';
export function ding(ok = true) {
  try {
    const c = audioCtx(), t = c.currentTime;
    (ok ? [660, 880] : [300, 220]).forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = ok ? 'sine' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.12); g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.25);
      o.connect(g).connect(c.destination); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.3);
    });
  } catch {}
}
