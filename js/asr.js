// 和打分老师说话：load() 预备模型（第一次要下载约 100MB，之后离线可用），score() 给一段录音和原句
let w, ready, seq = 0;
const wait = new Map(), listeners = new Set();
export const state = { phase: 'idle', loaded: 0, total: 0, error: '' };
function emit() { listeners.forEach(f => f(state)); }
export function onState(f) { listeners.add(f); f(state); return () => listeners.delete(f); }
export function load() {
  if (ready) return ready;
  w = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' });
  state.phase = 'loading'; emit();
  ready = new Promise((res, rej) => {
    w.onmessage = ({ data: d }) => {
      if (d.type === 'progress') { state.loaded = d.loaded; state.total = d.total; emit(); }
      else if (d.type === 'ready') { state.phase = 'ready'; emit(); res(); }
      else if (d.type === 'result') { wait.get(d.id)?.res(d); wait.delete(d.id); }
      else if (d.type === 'error') {
        if (d.id != null) { wait.get(d.id)?.rej(new Error(d.message)); wait.delete(d.id); }
        else { state.phase = 'error'; state.error = d.message; emit(); ready = null; rej(new Error(d.message)); }
      }
    };
    w.postMessage({ type: 'load' });
  });
  return ready;
}
export async function score(audio, text, names = []) {
  await load();
  const id = ++seq, a = new Float32Array(audio);
  return new Promise((res, rej) => { wait.set(id, { res, rej }); w.postMessage({ type: 'score', id, audio: a, text, names }, [a.buffer]); });
}
