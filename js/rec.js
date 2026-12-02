// 录音：麦克风只申请一次；说完自动停（静音约 1.2 秒），也可以再点一下停。
// 录下来的声音一份 16kHz 给打分，一份原采样率给“听我的录音”。
import { awake } from './awake.js';
let ctx, stream, src;

export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// 同时要两次麦克风（等授权时又点了一句），合成一次申请
let asking = null;
async function mic() {
  if (stream && stream.active) return;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('nomic');
  asking ??= navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
    .then(s => {
      // 等授权的时候已经切走了：这支麦克风不留着
      if (document.hidden) { s.getTracks().forEach(t => t.stop()); throw new DOMException('hidden', 'AbortError'); }
      stream = s; src = null;
    }).finally(() => { asking = null; });
  await asking;
}

// 切走、锁屏就放开麦克风，回来用的时候再要
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !stream) return;
  stream.getTracks().forEach(t => t.stop()); stream = src = null;
});

// 进“跟读”“表演”时就把麦克风要好，别等孩子开口了才弹出来。之前拒绝过的不再弹
export async function prepareMic() {
  try {
    const p = await navigator.permissions?.query({ name: 'microphone' });
    if (p?.state === 'prompt') await mic();
  } catch {}
}

// 要麦克风时系统可能弹出授权框：等了一会儿还没好，才提醒去点“允许”
export async function recordAsking(opt, onAsk) {
  const t = setTimeout(onAsk, 250);
  try { return await record(opt); } finally { clearTimeout(t); }
}
// 一句最多录多久：按词数给，短句也留够想一想的时间
export const secFor = words => Math.max(5, 3 + words * 0.9);

// onLevel(0~1) 用来画音量圈；maxSec 按句子长短给
export async function record({ maxSec = 8, onLevel } = {}) {
  const c = audioCtx();
  awake();
  await mic();
  src ??= c.createMediaStreamSource(stream);
  const from = src;
  const node = c.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let heard = false, quietFor = 0, total = 0, peak = 0, stopFn, done;
  const finished = new Promise(r => (done = r));
  const noise = { v: 0.01, n: 0 };
  node.onaudioprocess = e => {
    const d = new Float32Array(e.inputBuffer.getChannelData(0));
    chunks.push(d);
    let s = 0; for (const x of d) s += x * x;
    const rms = Math.sqrt(s / d.length), dt = d.length / c.sampleRate;
    total += dt; peak = Math.max(peak, rms);
    if (total < 0.3) { noise.v = (noise.v * noise.n + rms) / ++noise.n; }
    const thr = Math.max(0.02, noise.v * 3);
    if (rms > thr) { heard = true; quietFor = 0; } else if (heard) quietFor += dt;
    onLevel?.(Math.min(1, rms / 0.15));
    if ((heard && quietFor > 1.2) || total > maxSec) stop();
  };
  from.connect(node); node.connect(c.destination);
  function stop(byHand = false) {
    if (stopFn) return; stopFn = true;
    node.disconnect(); try { from.disconnect(node); } catch {} node.onaudioprocess = null;
    const n = chunks.reduce((a, b) => a + b.length, 0), all = new Float32Array(n);
    let o = 0; for (const ch of chunks) { all.set(ch, o); o += ch.length; }
    done({ samples: all, rate: c.sampleRate, heard: heard && peak > 0.025, slip: byHand && total < 0.6 });  // slip：刚点开就收回，不算没读
  }
  return { stop: () => stop(true), finished };
}

// 截掉首尾静音，留一点余量
function trim(a, rate) {
  const win = Math.round(rate * 0.02), thr = 0.015;
  let s = 0, e = a.length;
  const loud = i => { let m = 0; for (let j = i; j < Math.min(i + win, a.length); j++) m = Math.max(m, Math.abs(a[j])); return m > thr; };
  while (s < a.length && !loud(s)) s += win;
  while (e > s && !loud(e - win)) e -= win;
  s = Math.max(0, s - rate * 0.15); e = Math.min(a.length, e + rate * 0.25);
  return a.subarray(Math.floor(s), Math.floor(e));
}

export async function to16k(samples, rate) {
  const a = trim(samples, rate);
  if (!a.length) return new Float32Array(0);
  const len = Math.ceil(a.length * 16000 / rate);
  const off = new OfflineAudioContext(1, len, 16000);
  const buf = off.createBuffer(1, a.length, rate); buf.copyToChannel(a, 0);
  const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start();
  return (await off.startRendering()).getChannelData(0);
}

// 播放自己的录音，返回在播完时 resolve 的 Promise 和停止函数
export function playSamples(samples, rate) {
  const c = audioCtx();
  const a = trim(samples, rate);
  const buf = c.createBuffer(1, Math.max(1, a.length), rate); buf.copyToChannel(a, 0);
  const s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); s.start();
  const ended = new Promise(r => (s.onended = r));
  return { ended, stop: () => { try { s.stop(); } catch {} } };
}
