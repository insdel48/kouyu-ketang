// 打分老师（在后台线程里跑 Whisper，界面不卡）
import * as T from '../vendor/transformers.min.js';
import { makeScorer } from './scorer.js';
// 打分模型从魔搭（ModelScope）国内镜像下载：和 Hugging Face 上 onnx-community/whisper-base.en 文件一致（sha256 已核对），
// 国内约 5MB/秒；GitHub Pages 在国内只有几十 KB/秒。固定版本号，镜像更新也不会变。下载后由浏览器缓存，离线可用。
T.env.allowLocalModels = false;
T.env.allowRemoteModels = true;
T.env.remoteHost = 'https://www.modelscope.cn/models/';
T.env.remotePathTemplate = '{model}/resolve/{revision}/';
T.env.useBrowserCache = true;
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
      scorer ??= makeScorer(T, 'onnx-community/whisper-base.en', { revision: '9d78bd46c231709da406a078c469891bd21858a3', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: 'wasm', progress_callback: progress });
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
