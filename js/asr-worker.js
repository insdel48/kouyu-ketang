// 打分老师（在后台线程里跑 Whisper，界面不卡）
import * as T from '../vendor/transformers.min.js';
import { makeScorer } from './scorer.js';
T.env.allowRemoteModels = false;
T.env.allowLocalModels = true;
T.env.localModelPath = new URL('../models/', import.meta.url).href;
T.env.useBrowserCache = false; // 后台脚本 sw.js 已经把模型存在本机，不再存第二份
T.env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
T.env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
let scorer;
const files = {};
function progress(p) {
  if (p.status === 'progress' && p.total) {
    files[p.file] = [p.loaded, p.total];
    let a = 0, b = 0; for (const [x, y] of Object.values(files)) { a += x; b += y; }
    postMessage({ type: 'progress', loaded: a, total: b });
  }
}
onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      scorer ??= makeScorer(T, 'whisper-base.en', { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: 'wasm', progress_callback: progress });
      await scorer;
      postMessage({ type: 'ready' });
    } else if (data.type === 'score') {
      const s = await scorer;
      const r = await s.score(data.audio, data.text, data.names);
      postMessage({ type: 'result', id: data.id, ...r });
    }
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: String(e?.message || e) });
  }
};
