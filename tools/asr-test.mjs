// 本机校准打分：node tools/asr-test.mjs <transformers包目录> <样本目录> <模型目录（内含 whisper-base.en，可从魔搭下载）>
// 样本是 16k 单声道 f32le 原始文件；cases 里写每个样本该和哪句课文比
import fs from 'fs';
import path from 'path';
import { makeScorer } from '../js/scorer.js';
const [, , pkg, dir, models] = process.argv;
const T = await import(path.resolve(pkg, 'node_modules/@huggingface/transformers/src/transformers.js'));
T.env.allowRemoteModels = false;
T.env.localModelPath = path.resolve(models) + '/';
const s = await makeScorer(T, 'whisper-base.en', { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } });
const cases = [
  ['good1', 'Good morning, Miss Li. How are you?'],
  ['kid1', 'Good morning, Miss Li. How are you?'],
  ['kid2', "What's your name? My name is Ben."],
  ['part1', 'Good morning, Miss Li. How are you?'],
  ['wrong1', 'Good morning, Miss Li. How are you?'],
  ['zh1', 'Good morning, Miss Li. How are you?'],
  ['noise', 'Good morning, Miss Li. How are you?'],
  ['kid1', "What's your name? My name is Ben."],
];
for (const [f, t] of cases) {
  const buf = fs.readFileSync(path.join(dir, f + '.f32'));
  const a = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  const t0 = Date.now();
  const r = await s.score(a, t);
  console.log(f.padEnd(7), (Date.now() - t0 + 'ms').padStart(7), String(r.score).padStart(3), r.words.map(w => `${w.key}:${w.p.toFixed(2)}`).join(' '), '| heard:', r.heard);
}
