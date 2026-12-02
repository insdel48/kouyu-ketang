// 打分老师（在后台线程里跑，界面不卡）
import * as ort from '../vendor/ort.wasm.min.mjs';
import { makeScorer } from './scorer.js';
// 模型从魔搭（ModelScope）国内镜像下载：国内约 5MB/秒，GitHub Pages 在国内只有几十 KB/秒。
// 固定版本，下完核对 sha256，存进本机，以后离线可用（缓存名写在 sw.js 的保留名单里）。
const FROM = 'https://www.modelscope.cn/models/k2-fsa/sherpa-onnx-zipformer-gigaspeech-2023-12-12/resolve/f3df6639ceb3b2d0f17e923c82c0277541ae87cb/';
const FILES = {
  encoder: ['encoder-epoch-30-avg-1.int8.onnx', 72850738, 'd3eff4b1bd747bd781a47966795988539227d05638524b0313f26d3a166962d7'],
  decoder: ['decoder-epoch-30-avg-1.onnx', 2093080, '67e37018f3333a1b1349e1b51167e1fcad072a5a36e3eb295f31a00f0e0d371b'],
  joiner: ['joiner-epoch-30-avg-1.int8.onnx', 259417, '80160e45cca71dd52f6b0a6d3d12be18126f5308b2d4ba03f001300fea377c64'],
};
const TOTAL = Object.values(FILES).reduce((a, f) => a + f[1], 0);
ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
ort.env.logLevel = 'error';

const got = {}, CACHE = 'asr-v2';
const sha256 = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
async function get([name, size, sha]) {
  const cache = await caches.open(CACHE), hit = await cache.match(FROM + name);
  if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); if (b.length === size) return b; }
  // 卡住 20 秒没动静就断开，外面会自动再试
  const stall = new AbortController();
  let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), 20000); };
  alive();
  const res = await fetch(FROM + name, { signal: stall.signal });
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  const out = new Uint8Array(size), rd = res.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    alive();
    if (n + value.length > size) throw new Error(name + ' 大小不对');
    out.set(value, n); n += value.length; got[name] = n;
    postMessage({ type: 'progress', loaded: Object.values(got).reduce((a, b) => a + b, 0), total: TOTAL });
  }
  clearTimeout(timer);
  if (n !== size || await sha256(out) !== sha) throw new Error(name + ' 没下完整');
  await cache.put(FROM + name, new Response(out)).catch(() => {});  // 存不下也先用着
  return out;
}
async function build() {
  const stuck = new AbortController(), t = setTimeout(() => stuck.abort(), 20000);
  const pieces = await (await fetch(new URL('../data/pieces.json', import.meta.url), { signal: stuck.signal })).json();
  clearTimeout(t);
  const m = {};
  for (const k in FILES) m[k] = await get(FILES[k]);
  const s = await makeScorer(ort, m, pieces).catch(async e => {
    // 存的文件坏了才清掉，外面自动再试时重新下
    const c = await caches.open(CACHE);
    for (const k in FILES) if (await sha256(m[k]) !== FILES[k][2]) await c.delete(FROM + FILES[k][0]);
    throw e;
  });
  await s.score(Float32Array.from({ length: 24000 }, (_, i) => i > 8000 && i < 16000 ? Math.random() - 0.5 : 0), 'hello');  // 先空跑一遍，孩子第一句不用等它热身
  return s;
}
let scorer;
onmessage = async ({ data }) => {
  try {
    scorer ??= build();
    const s = await scorer;
    if (data.type === 'load') postMessage({ type: 'ready' });
    else postMessage({ type: 'result', id: data.id, ...await s.score(data.audio, data.text, data.names, data.vocab, data.rivals) });
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: String(e?.message || e) });
  }
};
