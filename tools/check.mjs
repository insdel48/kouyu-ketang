// 发布前检查：node tools/check.mjs（GitHub 上每次推送也会跑）
// 1. 课本数据完整：每句有说话人、英文、中文；说话人都在 cast 里；单词有图、例句里真有这个词
// 2. 每句、每个单词、每个例句都有读音文件（文件名规则和 tools/items.py 一致）
// 3. 离线缓存清单里的文件都存在
// 4. 打分规则的几个固定例子
import fs from 'fs';
import { lineKey, wordKey, exKey } from '../js/data.js';
import { grade, words } from '../js/scorer.js';

const errs = [];
const bad = m => errs.push(m);
const book = JSON.parse(fs.readFileSync('data/book.json', 'utf8'));
const keys = new Set();
for (const k of ['Teacher']) if (!book.cast[k]) bad(`cast 里缺 ${k}`);
for (const [k, c] of Object.entries(book.cast)) {
  for (const f of ['voice', 'color', 'icon']) if (!c[f]) bad(`cast.${k} 缺 ${f}`);
  if (!book.voices?.[c.voice]) bad(`cast.${k} 的声音 ${c.voice} 没写在 voices 里`);
  if (!fs.existsSync(`tools/voices/${c.voice}.wav`)) bad(`缺参考声音 tools/voices/${c.voice}.wav（运行 tools/make-voices.py）`);
}
const ids = new Set();
for (const u of book.units) {
  for (const f of ['id', 'no', 'title', 'cn']) if (!u[f]) bad(`单元 ${u.id} 缺 ${f}`);
  if (ids.has(u.id)) bad(`单元 id 重复：${u.id}`); ids.add(u.id);
  if (!u.lessons?.length) bad(`${u.id} 没有课文`);
  for (const les of u.lessons || []) {
    if (ids.has(les.id)) bad(`课 id 重复：${les.id}`); ids.add(les.id);
    if (!les.title) bad(`${les.id} 缺标题`);
    les.lines.forEach((ln, i) => {
      if (!ln.en || !ln.cn) bad(`${les.id}#${i} 缺英文或中文`);
      if (!book.cast[ln.who]) bad(`${les.id}#${i} 说话人 ${ln.who} 不在 cast 里`);
      if (!words(ln.en).length) bad(`${les.id}#${i} 英文里没有词`);
      keys.add(lineKey(les, i));
    });
  }
  for (const w of u.words || []) {
    if (!w.en || !w.cn || !w.pic) bad(`${u.id} 单词 ${w.en} 缺英文/中文/图`);
    if (w.pic?.startsWith('pics/') && !fs.existsSync('icons/' + w.pic)) bad(`${u.id} 单词 ${w.en} 的图 icons/${w.pic} 不存在`);
    keys.add(wordKey(w));
    if (w.ex) {
      if (!new RegExp(`\\b${w.en}\\b`, 'i').test(w.ex)) bad(`${u.id} 单词 ${w.en} 的例句里找不到这个词：${w.ex}`);
      if (!w.exCn) bad(`${u.id} 单词 ${w.en} 的例句缺中文`);
      keys.add(exKey(w));
    }
  }
}
for (const k of keys) if (!fs.existsSync(`audio/${k}.mp3`)) bad(`缺读音 audio/${k}.mp3（运行 tools/tts.py 生成）`);
const sw = fs.readFileSync('sw.js', 'utf8');
for (const f of JSON.parse(sw.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'))) if (f !== './' && !fs.existsSync(f)) bad(`sw.js 缓存清单里的 ${f} 不存在`);
for (const f of fs.readdirSync('js')) if (!sw.includes(`'js/${f}'`)) bad(`js/${f} 没写进 sw.js 的缓存清单，离线时会打不开`);

// 打分规则
const W = (t, ps) => words(t).map((w, i) => ({ ...w, p: ps[i] }));
const t = 'Good morning, Miss Li.';
const ok = grade(W(t, [0.9, 0.9, 0.6, 0.2]), 'Good morning, Miss Lee.');
if (ok.score < 90) bad(`读对了（人名听成近音）应该高分，实际 ${ok.score}`);
const half = grade(W(t, [0.9, 0.9, 0.05, 0.05]), 'Good morning.');
if (half.score > 60 || half.score < 30) bad(`只读一半应在 30~60 分，实际 ${half.score}`);
const none = grade(W(t, [0.3, 0.3, 0.3, 0.3]), '(water running)');
if (none.score > 10) bad(`没说话应接近 0 分，实际 ${none.score}`);
const nm = grade(W('Here, Miss Gao.', [0.9, 0.9, 0.05]), 'Here, Miss Gal.', ['Gao']);
if (nm.score < 90) bad(`拼音人名读了就该算对，实际 ${nm.score}`);
const nm0 = grade(W('Here, Miss Gao.', [0.05, 0.05, 0.05]), '', ['Gao']);
const hy = grade(W('Show me your pencil-case.', [0.9, 0.9, 0.9, 0.2]), 'Show me your pencil case.');
if (hy.score < 90) bad(`pencil-case 听成两个词也该算对，实际 ${hy.score}`);
const okw = grade(W('OK!', [0.3]), 'Okay!');
if (okw.score < 90) bad(`OK 和 Okay 应算同一个词，实际 ${okw.score}`);
if (nm0.score > 10) bad(`什么都没读时人名不能白给分，实际 ${nm0.score}`);

if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log(`检查通过：${book.units.length} 个单元，${keys.size} 个读音`);
