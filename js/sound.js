// 播放课文原声（mp3）。同一时间只放一个。
const el = new Audio();
el.preload = 'auto';
let token = 0, pending = null;
export let rate = 1;
export function setRate(r) { rate = r; el.playbackRate = r; }
// 停下时让正在等的播放立刻返回 false，调用方就知道被打断了
export function stop() { token++; el.pause(); pending?.(false); pending = null; }
export function play(key) {
  stop();
  const my = token;
  el.src = `audio/${key}.mp3`;
  el.playbackRate = rate;
  return new Promise(res => {
    const end = () => { el.onended = el.onerror = null; if (pending === done) pending = null; res(my === token); };
    const done = ok => { el.onended = el.onerror = null; res(ok); };
    pending = done;
    el.onended = end; el.onerror = end;
    el.play().catch(() => { if (my === token) end(); });  // 已经换了下一句：迟到的失败不许动新的那句
  });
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
