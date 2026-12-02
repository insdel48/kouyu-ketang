// 和打分老师说话：load() 预备模型（第一次要下载约 80MB（模型 75MB 加识别库），之后离线可用），score() 给一段录音和原句
import { book, vocab, singles } from './data.js';
let w, ready, seq = 0;
const wait = new Map(), listeners = new Set();
export const state = { phase: 'idle', loaded: 0, total: 0, error: '' };
function emit() { listeners.forEach(f => f(state)); }
export function onState(f) { listeners.add(f); f(state); return () => listeners.delete(f); }
// 打分包没下下来：连上网、或过一会儿，自己再试，不用人点
let tries = 0, timer = 0;
function retryLater() {
  clearTimeout(timer);
  timer = setTimeout(retry, [4, 15, 45, 120][Math.min(tries++, 3)] * 1000);
}
const retry = () => { if (state.phase === 'error') load().catch(() => {}); };
addEventListener('online', () => { tries = 0; retry(); });
export function load() {
  if (ready) return ready;
  state.phase = 'loading'; state.loaded = state.total = 0; emit();
  ready = new Promise((res, rej) => {
    try { w = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' }); } catch (e) {
      setTimeout(() => { ready = null; state.phase = 'error'; emit(); retryLater(); });
      rej(e); return;
    }
    w.onmessage = ({ data: d }) => {
      if (d.type === 'progress') { state.loaded = d.loaded; state.total = d.total; emit(); }
      else if (d.type === 'ready') { state.phase = 'ready'; tries = 0; emit(); res(); }
      else if (d.type === 'result') { wait.get(d.id)?.res(d); wait.delete(d.id); }
      else if (d.type === 'error') {
        if (d.id != null) { wait.get(d.id)?.rej(new Error(d.message)); wait.delete(d.id); }
        else { state.phase = 'error'; state.error = d.message; emit(); ready = null; w.terminate(); retryLater(); rej(new Error(d.message)); }
      }
    };
    // 打分线程自己没起来（文件没下到、浏览器不支持）：告诉所有在等的，下次再点重新来
    w.onerror = e => {
      const err = new Error(e.message || 'worker');
      w.terminate(); ready = null;
      wait.forEach(x => x.rej(err)); wait.clear();
      state.phase = 'error'; state.error = err.message; emit(); retryLater(); rej(err);
    };
    w.postMessage({ type: 'load' });
  });
  return ready;
}
export async function score(audio, text) {
  await load();
  const id = ++seq;
  return new Promise((res, rej) => { wait.set(id, { res, rej }); w.postMessage({ type: 'score', id, audio, text, names: book.names, vocab: vocab(), rivals: singles() }, [audio.buffer]); });
}
