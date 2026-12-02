// 本机校准打分：node tools/asr-test.mjs <onnxruntime-web 包目录> <模型目录> <样本清单.json>
// 模型目录放 js/asr-worker.js 里列的三个文件（从魔搭下载）。
// 样本清单：[{ "f": "16k 单声道 f32le 文件", "text": "读对的原句", "other": "没读的另一句" }]，
// 上次用的是 speechocean762（OpenSLR 101）里 6～9 岁中国孩子的录音。改打分前后都跑一遍，两个数都不许变差。
import fs from 'fs';
import path from 'path';
import { makeScorer } from '../js/scorer.js';
import { loadBook, book, vocab, singles } from '../js/data.js';
const [, , pkg, dir, list] = process.argv;
globalThis.fetch = async () => ({ json: async () => JSON.parse(fs.readFileSync('data/book.json', 'utf8')) });
await loadBook();
const ort = await import(path.resolve(pkg, 'dist/ort.node.min.mjs'));
const m = f => fs.readFileSync(path.join(dir, f));
const s = await makeScorer(ort, { encoder: m('encoder-epoch-30-avg-1.int8.onnx'), decoder: m('decoder-epoch-30-avg-1.onnx'), joiner: m('joiner-epoch-30-avg-1.int8.onnx') }, JSON.parse(fs.readFileSync('data/pieces.json', 'utf8')));
let n = 0, pass = 0, leak = 0, ms = 0;
for (const c of JSON.parse(fs.readFileSync(list, 'utf8'))) {
  const b = fs.readFileSync(path.resolve(path.dirname(list), c.f)), a = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const t0 = performance.now(), r = await s.score(a, c.text, book.names, vocab(), singles());
  ms += performance.now() - t0; n++;
  if (r.score >= 60) pass++; else console.log(r.score, c.text, '|', r.heard);
  if ((await s.score(a, c.other, book.names, vocab(), singles())).score >= 60) leak++;
}
console.log(`读对判及格 ${(100 * pass / n).toFixed(1)}%，没读这句却判及格 ${(100 * leak / n).toFixed(1)}%，平均 ${(ms / n).toFixed(0)} 毫秒`);
process.exit();
