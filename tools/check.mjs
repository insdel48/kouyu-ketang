// 发布前检查：node tools/check.mjs（GitHub 上每次推送也会跑）
// 1. 课本数据完整：每句有说话人、英文、中文；说话人都在 cast 里；单词有图、例句里真有这个词
// 2. 每句、每个单词、每个例句都有读音文件（文件名规则和 tools/items.py 一致）
// 3. 离线缓存清单里的文件都存在
// 4. 打分规则的几个固定例子
import fs from 'fs';
import { lineKey, wordKey, exKey, spotId, tapBoxes } from '../js/data.js';
import { grade, words, level, splitter, spellings } from '../js/scorer.js';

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
for (const u of [...book.units, { id: 'extra', no: '-', title: '-', cn: '-', lessons: book.extra }]) {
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
// 书页：57 页齐全；每处可点区域指向存在的句子/单词（几句连读用 +），框在页面内；目录跳转页码有效；
// 单元课文里的句子都能在书上点到（扫描本上没有的写进 NOT_ON_PAGE 并说明）
const NOT_ON_PAGE = new Set(['u3-story-6']);  // 2026 版故事多了一句 “My pencil!”，扫描本上没有这个气泡，只在表演里播放
if (book.pages?.length !== 57) bad(`书页应为 57 页，实际 ${book.pages?.length}`);
const onPage = new Set();
for (const p of book.pages || []) for (const s of p.spots) {
  const ids = Array.isArray(s.k) ? s.k : [s.k];
  const [x, y, w, h] = s.b;
  if (!(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.001 && y + h <= 1.001)) bad(`第 ${p.n} 页 ${ids.join('+')} 的框超出页面：${s.b}`);
  for (const k of ids) {
    if (k.startsWith('go:')) { const t = +k.slice(3); if (!(t >= 1 && t <= 57)) bad(`第 ${p.n} 页目录跳转页码不对：${k}`); continue; }
    if (!keys.has(k)) bad(`第 ${p.n} 页可点区域 ${k} 找不到对应的句子或单词`);
    onPage.add(k);
  }
}
// 点在一处的字上，点到的必须就是它（曾经气泡的点击区互相压住，点这句读了旁边那句）。字框本身就重叠的地方不算，但正中间一定要对
for (const p of book.pages || []) {
  const boxes = tapBoxes(p.spots), inside = (b, x, y) => b[0] <= x && x <= b[0] + b[2] && b[1] <= y && y <= b[1] + b[3];
  const hit = (x, y) => boxes.reduce((best, b, i) => inside(b, x, y) && (best < 0 || b[4] >= boxes[best][4]) ? i : best, -1);
  p.spots.forEach((s, i) => {
    const [x, y, w, h] = s.b;
    for (const fx of [.05, .25, .5, .75, .95]) for (const fy of [.1, .5, .9]) {
      const px = x + w * fx, py = y + h * fy, mid = fx === .5 && fy === .5;
      if (!mid && p.spots.some((o, j) => j !== i && inside(o.b, px, py))) continue;
      const k = hit(px, py);
      if (k < 0 || k !== i && spotId(p.spots[k]) !== spotId(s)) { bad(`第 ${p.n} 页点在 ${spotId(s)} 的字上会点到 ${k < 0 ? '空白' : spotId(p.spots[k])}：检查 js/data.js 的 tapBoxes 或 tools/spots-fix.json`); return; }
    }
  });
}
for (const u of book.units) for (const les of u.lessons) les.lines.forEach((_, i) => {
  const k = lineKey(les, i);
  if (!onPage.has(k) && !NOT_ON_PAGE.has(k)) bad(`${k}（${les.lines[i].en}）在书页上点不到：检查 tools/spots-fix.json`);
});
for (const n of Array.from({ length: 57 }, (_, i) => i + 1)) if (!fs.existsSync(`book/${String(n).padStart(2, '0')}.bin`)) bad(`缺加密书页 book/${String(n).padStart(2, '0')}.bin（运行 tools/book-encrypt.mjs）`);

if (!fs.existsSync('data/key-check.bin') || fs.statSync('data/key-check.bin').size !== 33) bad('data/key-check.bin 缺了或大小不对（应为 33 字节，运行 tools/book-encrypt.mjs）');
for (const f of fs.readdirSync('audio')) if (f.endsWith('.mp3') && !keys.has(f.slice(0, -4))) bad(`audio/${f} 已经没有对应的句子，删掉它`);
for (const k of keys) if (!fs.existsSync(`audio/${k}.mp3`)) bad(`缺读音 audio/${k}.mp3（运行 tools/tts.py 生成）`);
const sw = fs.readFileSync('sw.js', 'utf8');
for (const f of JSON.parse(sw.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'))) if (f !== './' && !fs.existsSync(f)) bad(`sw.js 缓存清单里的 ${f} 不存在`);
for (const f of fs.readdirSync('js')) if (!sw.includes(`'js/${f}'`)) bad(`js/${f} 没写进 sw.js 的缓存清单，离线时会打不开`);

// 打分规则。lp 是每个词的把握（对数）：读对约 0~-2，没读或读成别的约 -7 以下
const W = (t, ps) => words(t).map((w, i) => ({ ...w, lp: ps[i] }));
const t = 'Good morning, Miss Li.', LI = ['Li'];
const want = (name, r, lo, hi) => { if (!(r.score >= lo && r.score <= hi)) bad(`打分：${name}，应在 ${lo}~${hi} 分，实际 ${r.score}`); };
want('读对了（人名听成近音）', grade(W(t, [-0.1, -0.3, -0.5, -6]), 'good morning miss lee', LI), 90, 100);
want('只读一半', grade(W(t, [-0.1, -0.1, -9, -9]), 'good morning', LI), 30, 60);
want('没说话', grade(W(t, [-5, -5, -6, -6]), ''), 0, 10);
want('拼音人名读了就算', grade(W('Here, Miss Gao.', [-0.2, -0.2, -8]), 'here miss gal', ['Gao']), 90, 100);
want('什么都没读，人名不白给分', grade(W('Here, Miss Gao.', [-9, -9, -9]), '', ['Gao']), 0, 10);
want('说了一大串别的，人名不白给分', grade(W("I'm Koto.", [-0.1, -7]), "i'm a fish i can swim", ['Koto']), 0, 59);
want('pencil-case 听成两个词', grade(W('Show me your pencil-case.', [-0.1, -0.1, -0.1, -5]), 'show me your pencil case'), 90, 100);
want('OK 和 Okay 是同一个词', grade(W('OK!', [-4]), 'okay'), 90, 100);
want('口音重但贴得上', grade(W('I like pink.', [-1, -1.5, -2]), 'a lie pin'), 85, 100);
want('读成课本里另一个词', grade(W('bag', [-2]), 'book', [], ['bag', 'book']), 0, 59);
want('词序读反', grade(W('Good morning.', [-6, -0.1]), 'morning good'), 0, 59);
want('听漏了一个词、剩下的次序凑巧像', grade(W('Seven four four one.', [-0.5, -1, -1, -1]), 'start one four what'), 60, 100);
want('意思读反', grade(W('I can fly.', [-0.1, -0.1, -0.1]), "i can't fly", [], ['can', 'cant', 'fly']), 0, 84);
want('意思读反（分开说）', grade(W('I can fly.', [-0.1, -0.1, -0.1]), 'i can not fly'), 0, 84);
want('意思读反（连着说）', grade(W('I can fly.', [-0.1, -0.1, -0.1]), 'i cannot fly'), 0, 84);
want('只读了 I am', grade(W("I'm Koto.", [-0.1, -7]).map((w, i) => i ? w : { ...w, also: ['i am'] }), 'i am', ['Koto']), 0, 84);
want('人名没读', grade(W('Here, Mr Leo.', [-0.1, -0.1, -12]), 'here mr', ['Leo']), 0, 84);
want('读成另一个人名', grade(W("I'm Koto.", [-0.1, -7]), "i'm ben", ['Koto', 'Ben']), 0, 84);
want('句子里换了一个词', grade(W('I like pink.', [-0.1, -0.1, -2]), 'i like green', [], ['pink', 'green']), 0, 84);
// 说话再轻也要送去认，没人说话的底噪不认（Andy 报过：轻一点就说“没听清”）
const tone = f => Float32Array.from({ length: 32000 }, (_, i) => f(i / 16000) * Math.sin(i * 0.3));
if (!level(tone(s => s > 0.5 && s < 1 ? 0.001 : 0.00005))) bad('很轻的说话声被当成没人说话（js/scorer.js 的 level）');
if (level(tone(() => 0.05)) || level(new Float32Array(32000))) bad('嗡嗡声、静音应当成没人说话（js/scorer.js 的 level）');
// 全书每个词都切得出词片，否则没法打分
const cut = splitter(JSON.parse(fs.readFileSync('data/pieces.json', 'utf8')));
const allEn = [...book.units, { lessons: book.extra }].flatMap(u => [...u.lessons.flatMap(l => l.lines.map(x => x.en)), ...(u.words || []).map(w => w.en)]);
for (const w of allEn.flatMap(words)) for (const x of spellings(w).flatMap(y => y.split(' '))) if (!cut(x).length) bad(`“${w.show}”切不出词片，没法打分（js/scorer.js 的 words/spellings）`);
// 识别库换了文件，后台脚本的名单要跟着换
for (const f of fs.readdirSync('vendor')) if (!sw.includes(`'/vendor/${f}'`)) bad(`vendor/${f} 没写进 sw.js 的 VENDOR，升级时会被清掉`);
// 打分模型单独存着，后台脚本更新时不能把它清掉，不然每次发布都要重下 75MB
const keep = fs.readFileSync('js/asr-worker.js', 'utf8').match(/CACHE = '([^']+)'/)?.[1];
if (!keep || !new RegExp(`ASR = '${keep}'`).test(sw) || !/\[SHELL, HEAVY, MEDIA, ASR\]/.test(sw)) bad(`打分模型的缓存名 ${keep} 没写进 sw.js 的保留名单`);

// 样式：同一个类名只许有一处基础规则；两个各有自己样式的类不许叠在一个元素上（曾经书页的 .stage 把单词游戏挤乱、.turn 箭头样式串到气泡上）
// 动效只有一套：时长和曲线只在 css 的 :root 里定义
function cssProblems(css) {
  const out = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/("|')(?:\\.|(?!\1).)*\1/g, "''");
  let top = '', d = 0, skip = -1;  // 同名规则只看不在 @media 里的
  for (const [piece] of css.matchAll(/[^{}]*[{}]|[^{}]+$/g)) {
    if (skip < 0 && /^\s*@(media|keyframes|supports)/.test(piece)) skip = d;
    if (skip < 0) top += piece;
    if (piece.endsWith('{')) d++;
    if (piece.endsWith('}') && --d === skip) skip = -1;
  }
  const single = new Set(), own = new Set(), compound = [];
  for (const [, sels, body] of top.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = sels.replace(/:is\([^)]*\)|:not\([^)]*\)|:has\([^)]*\)/g, ':x').split(',').map(x => x.trim());
    const onlyTransition = /^\s*transition:[^;]*;?\s*$/.test(body);
    for (const sel of list) {
      if (/^\.[\w-]+$/.test(sel)) {
        if (onlyTransition) continue;  // 一条规则给好几个类加同样的过渡，是共用
        if (single.has(sel)) out.push(`${sel} 有两处基础规则：换个名字或合并`);
        single.add(sel); own.add(sel);
      }
      for (const [c] of sel.matchAll(/(?:\.[\w-]+){2,}/g)) compound.push(c);
    }
  }
  for (const c of new Set(compound)) {
    const both = c.match(/\.[\w-]+/g).filter(x => own.has(x));
    if (both.length > 1) out.push(`${c}：${both.join(' 和 ')} 各自都有一套样式，叠在一起会串：换个状态名`);
  }
  for (const m of css.replace(/:root \{[\s\S]*?\n\}/, '').matchAll(/(?:transition|animation)(?:-duration|-timing-function|-delay)?:([^;}]*)/g)) {
    const v = m[1].replace(/var\([^()]*\)/g, '').replace(/\b0s\b/g, '');
    if (/\d\s*m?s\b|cubic-bezier|\bease\b|ease-|steps\(/.test(v)) out.push(`“${m[0].trim()}”自己写了时长或曲线：改用 :root 里的 --t-* / --e-*`);
  }
  return out;
}
// 检查自己的例子：该拦的要拦住，正常写法不误报
for (const x of ['.a { top: 0 }\n.a { left: 0 }', '.turn { top: 0 }\n.spot { top: 0 }\n.spot.turn { left: 0 }', '.turn { top: 0 }\n.spot { top: 0 }\n.turn.spot { left: 0 }', '.turn, .x { top: 0 }\n.spot { top: 0 }\n.spot.turn { left: 0 }', '.a { transition: top .2s }', '.stage, .q { display: grid }\n.stage { height: 1px }', '.a { animation: x var(--t-a) steps(2, end) }', '.a { animation: x var(--t-a) ease-in-out }', '.a { transition-delay: calc(var(--i) * 40ms) }'])
  if (!cssProblems(x).length) bad(`样式检查漏了：${x}`);
for (const x of ['.card { top: 0 }\n.card.active { left: 0 }', '.a::after { content: "animation: .2s" }', '.a { top: 0 }\n@media (x) { .a { left: 0 } }\n.b { top: 0 }', '.a, .b { transition: top var(--t-a) var(--e-a) }\n.a { top: 0 }', '.a { animation: spin var(--t-a) linear infinite; transition: visibility 0s var(--t-a) }'])
  if (cssProblems(x).length) bad(`样式检查误报：${x} → ${cssProblems(x)}`);
for (const m of cssProblems(fs.readFileSync('css/app.css', 'utf8'))) bad(`css/app.css 里 ${m}`);
for (const f of fs.readdirSync('js')) if (f !== 'motion.js' && /\.animate\(/.test(fs.readFileSync('js/' + f, 'utf8'))) bad(`js/${f} 直接调了 animate()：改用 js/motion.js 里的 enter/exit/swap/change/pop/shake/fly/animate`);

if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log(`检查通过：${book.units.length} 个单元，${keys.size} 个读音`);
