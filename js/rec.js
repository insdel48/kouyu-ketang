// 录音：边录边认。整句读到了马上停、马上有分；没读完就多等一会儿，也可以点一下停。
// 有没有读、读完没有，由识别模型说了算，不按音量大小卡（平板麦克风音量差别很大，轻声的孩子也要听得到）。
// 录下来的声音一份 16kHz 给打分，一份原采样率给“听我的录音”。
import { awake } from './awake.js';
import * as asr from './asr.js';
import { words } from './scorer.js';
let ctx, stream, src;

export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
let loaded;
const worklet = c => loaded ??= c.audioWorklet.addModule(new URL('./rec-worklet.js', import.meta.url)).catch(e => { loaded = null; throw e; });

// 同时要两次麦克风（等授权时又点了一句），合成一次申请
// 回声消除和降噪会让安卓切到“打电话”的收音方式，压低孩子的声音、吞掉开头，所以关掉
let asking = null;
async function mic() {
  if (stream && stream.active) return;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('nomic');
  asking ??= navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } })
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
    worklet(audioCtx()).catch(() => {});
    const p = await navigator.permissions?.query({ name: 'microphone' });
    if (p?.state === 'prompt') await mic();
  } catch {}
}

// 要麦克风时系统可能弹出授权框：等了一会儿还没好，才提醒去点“允许”
export async function recordAsking(opt, onAsk) {
  const t = setTimeout(onAsk, 250);
  try { return await record(opt); } finally { clearTimeout(t); }
}

// text：正在读哪句；onLevel(0~1) 用来画音量圈
// finished 给出 { samples, rate, slip, score }：score() 拿打分结果，多半已经算好（有 res 就是）
export async function record({ text, onLevel }) {
  const c = audioCtx(), n = words(text).length;
  awake();
  await Promise.all([mic(), worklet(c)]);
  if (c.state !== 'running') await Promise.race([c.resume(), wait(600)]);
  src ??= c.createMediaStreamSource(stream);
  const from = src, node = new AudioWorkletNode(c, 'rec', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
  const chunks = [];
  // 一句最多录多久：按词数给，短句也留够想一想的时间；没读完时停多久算不读了：句子越长越要换气
  const maxSec = Math.max(6, 4 + n * 0.9), hold = n <= 1 ? 0.8 : n <= 3 ? 1.1 : 1.5;
  let total = 0, floor = 0.003, peak = 0.02, loudFor = 0, first = -1, lastLoud = -1, over = false, done;
  let ans = null, job = null, asked = 0;  // ans：最近一次边录边认的结果；at 是它听到第几秒
  const finished = new Promise(r => (done = r));
  const all = () => { const a = new Float32Array(chunks.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of chunks) { a.set(x, o); o += x.length; } return a; };
  const fresh = at => lastLoud <= at - 0.1;  // 那之后没再出声
  // 开口前的空白不送去认，留一秒余量
  const hear = async () => asr.score(await to16k(all().subarray(Math.max(0, Math.round((first - 1) * c.sampleRate))), c.sampleRate), text);
  function peek() {
    const at = asked = total;
    const p = job = hear().then(res => { if (job === p) ans = { res, at }; }, () => {}).finally(() => { if (job === p) job = null; });
    p.at = at;
  }
  node.port.onmessage = ({ data: d }) => {
    if (over) return;
    chunks.push(d);
    let s = 0; for (const x of d) s += x * x;
    const rms = Math.sqrt(s / d.length), dt = d.length / c.sampleRate;
    total += dt;
    const loud = rms > Math.max(0.0015, floor * 3);
    floor += (rms - floor) * (rms < floor ? 0.3 : 0.01);
    peak = Math.max(peak * 0.995, rms);
    loudFor = loud ? loudFor + dt : 0;
    if (loudFor > 0.05) { if (first < 0) first = total; lastLoud = total; }
    onLevel?.(Math.min(1, rms / peak));
    const quiet = lastLoud < 0 ? 0 : total - lastLoud;
    if (asr.state.phase === 'ready') {
      // 停口一会儿就先认一遍；一直有声音（开着电视）或没听见声音（特别轻），隔一秒多也认一遍
      if (!job && total > 0.5 && ((quiet >= 0.25 && !fresh(asked)) || total - asked >= 1.2)) peek();
      if (ans && !ans.res.silent) {
        const { res, at } = ans, still = fresh(at), rest = res.rest + (still ? total - at : 0);
        const complete = res.words.every(w => w.level === 'good');
        if (still && quiet >= (complete ? 0.25 : hold) || res.rest >= (complete ? 0.6 : hold + 0.3) || still && rest >= hold + 0.3 && quiet >= 0.25) return stop();
      }
    } else if (quiet > 1.2) return stop();  // 打分包还没好：停一下就算读完
    if (total > maxSec) stop();
  };
  from.connect(node); node.connect(c.destination);
  function stop(byHand = false) {
    if (over) return; over = true;
    node.port.onmessage = null; node.disconnect(); try { from.disconnect(node); } catch {}
    const samples = all(), was = ans, at = was && (fresh(was.at) || was.res.rest >= 0.6 && !byHand);
    const res = at ? was.res : null, p = job && fresh(job.at) ? job : null;
    done({
      samples, rate: c.sampleRate, res,
      slip: byHand && total < 0.6 && first < 0,  // 刚点开就收回，不算没读
      silent: res ? res.silent : first < 0,
      async score() { if (res) return res; if (p) { await p; if (ans && ans !== was) return ans.res; } return hear(); },
    });
  }
  return { stop: () => stop(true), finished };
}

// 截掉首尾静音，留一点余量（只给回放用）
function trim(a, rate) {
  const win = Math.round(rate * 0.02);
  let pk = 0; for (const x of a) pk = Math.max(pk, Math.abs(x));
  const thr = Math.max(0.002, pk * 0.08);
  let s = 0, e = a.length;
  const loud = i => { let m = 0; for (let j = Math.max(0, i); j < Math.min(i + win, a.length); j++) m = Math.max(m, Math.abs(a[j])); return m > thr; };
  while (s < a.length && !loud(s)) s += win;
  while (e > s && !loud(e - win)) e -= win;
  return a.subarray(Math.floor(Math.max(0, s - rate * 0.15)), Math.floor(Math.min(a.length, e + rate * 0.25)));
}

async function to16k(a, rate) {
  if (!a.length) return new Float32Array(0);
  const off = new OfflineAudioContext(1, Math.ceil(a.length * 16000 / rate), 16000);
  const buf = off.createBuffer(1, a.length, rate); buf.copyToChannel(a, 0);
  const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start();
  return (await off.startRendering()).getChannelData(0);
}

// 播放自己的录音，返回在播完时 resolve 的 Promise 和停止函数。声音录得轻就放大些
export function playSamples(samples, rate) {
  const c = audioCtx();
  const a = trim(samples, rate);
  const buf = c.createBuffer(1, Math.max(1, a.length), rate); buf.copyToChannel(a, 0);
  let pk = 0; for (const x of a) pk = Math.max(pk, Math.abs(x));
  const s = c.createBufferSource(), g = c.createGain();
  g.gain.value = Math.min(12, Math.max(1, 0.7 / Math.max(pk, 1e-4)));
  s.buffer = buf; s.connect(g).connect(c.destination); s.start();
  const ended = new Promise(r => (s.onended = r));
  return { ended, stop: () => { try { s.stop(); } catch {} } };
}
