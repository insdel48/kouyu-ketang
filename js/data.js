// 课本内容和音频文件名。lineKey/wordKey 必须和 tools/items.py 一致（tools/check.mjs 核对）
export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const lineKey = (les, i) => `${les.id}-${i}`;
export const wordKey = w => 'w-' + slug(w.en);
export const exKey = w => 'x-' + slug(w.en);
export let book;
const info = new Map();
export async function loadBook() {
  book = await (await fetch('data/book.json')).json();
  info.clear();
  for (const u of [...book.units, { lessons: book.extra || [] }]) {
    for (const les of u.lessons) les.lines.forEach((ln, i) => info.set(lineKey(les, i), { ...ln, les, unit: u }));
    for (const w of u.words || []) if (!info.has(wordKey(w))) info.set(wordKey(w), { en: w.en, cn: w.cn, word: w, unit: u });
  }
  return book;
}
// 书页上可点的一处：一句课文、一个单词，或一个气泡里连着的几句（音频名用 + 连起来）
export const spotId = s => Array.isArray(s.k) ? s.k.join('+') : s.k;
export function lineInfo(id) {
  if (!id || id.startsWith('go:')) return null;
  if (!id.includes('+')) return info.get(id);
  const parts = id.split('+').map(k => info.get(k));
  if (parts.some(x => !x)) return null;
  return { en: parts.map(x => x.en).join(' '), cn: parts.map(x => x.cn).join(''), who: parts[0].who, unit: parts[0].unit, keys: id.split('+') };
}
// 一个单元的书页上能跟读的地方（算星星用）
export const unitSpots = u => book.pages.slice(u.pages[0] - 1, u.pages[1]).flatMap(p => p.spots.map(spotId)).filter(id => lineInfo(id));
export const unitById = id => book.units.find(u => u.id === id);
// 一个单元里所有要跟读的句子（按课的顺序）
export function unitLines(u) {
  const out = [];
  for (const les of u.lessons) les.lines.forEach((ln, i) => out.push({ ...ln, les, i, key: lineKey(les, i) }));
  return out;
}
export const cast = who => book.cast[who] || book.cast.Teacher;

// 单词图片：emoji 直接显示；"pics/xxx.svg" 显示 icons/pics 里画的图（emoji 里没有的东西）
export const picHtml = (pic, size) => pic?.startsWith('pics/')
  ? `<img class="pimg" src="icons/${pic}" alt=""${size ? ` style="width:${size};height:${size}"` : ''}>`
  : String(pic ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 全书的读音文件名（和 tools/items.py、tools/check.mjs 一致）
export function audioKeys() {
  const out = new Set(info.keys());
  for (const u of book.units) for (const w of u.words || []) if (w.ex) out.add(exKey(w));
  return [...out];
}
// 全书用到的英文词（打分时用：清楚地读成了书里另一个词，就不算对）
let vocabList;
export const vocab = () => vocabList ??= [...new Set([...info.values()].flatMap(x => x.en.toLowerCase().replace(/['’]/g, '').split(/[^a-z]+/)).filter(Boolean))];
// 课本的单词表（读单个词时在里面比）
export const singles = () => [...new Set(book.units.flatMap(u => (u.words || []).map(w => w.en.toLowerCase().replace(/-/g, ' '))))];
// 书页上每一处的点击区：比字大一圈好点；挨得近的从中间分开，但谁也不切进自己的字里。
// 字框本身就压着的（斜着排的歌词），小的放上层。返回 [x, y, w, h, 层]（tools/check.mjs 核对点在字上就是它）
const PAD = [0.018, 0.011];
export function tapBoxes(spots) {
  const raw = spots.map(s => s.b), jump = spots.map(s => spotId(s).startsWith('go:'));
  const area = raw.map(r => r[2] * r[3]), rank = area.map(a => area.filter(b => b > a).length);
  return raw.map((r, i) => {
    if (jump[i]) return [...r, 0];
    const lo = [r[0] - PAD[0], r[1] - PAD[1]], hi = [r[0] + r[2] + PAD[0], r[1] + r[3] + PAD[1]];
    raw.forEach((o, j) => {
      if (j === i || jump[j]) return;
      // 在横、竖里隔得更开的那个方向上分界
      const gap = a => Math.max(o[a] - r[a] - r[a + 2], r[a] - o[a] - o[a + 2]);
      const a = gap(0) / PAD[0] > gap(1) / PAD[1] ? 0 : 1;
      if (gap(a) >= 2 * PAD[a]) return;
      if (o[a] + o[a + 2] / 2 >= r[a] + r[a + 2] / 2) hi[a] = Math.min(hi[a], Math.max(r[a] + r[a + 2], (r[a] + r[a + 2] + o[a]) / 2));
      else lo[a] = Math.max(lo[a], Math.min(r[a], (r[a] + o[a] + o[a + 2]) / 2));
    });
    // 多出来的一圈不许盖到别人的字上
    const cross = (o, x0, y0, x1, y1) => o[0] < x1 && x0 < o[0] + o[2] && o[1] < y1 && y0 < o[1] + o[3];
    raw.forEach((o, j) => {
      if (j === i || jump[j]) return;
      for (const a of [1, 0]) {
        const strip = (p, q) => a ? cross(o, lo[0], p, hi[0], q) : cross(o, p, lo[1], q, hi[1]);
        if (strip(lo[a], r[a])) lo[a] = Math.min(r[a], Math.max(lo[a], o[a] + o[a + 2]));
        if (strip(r[a] + r[a + 2], hi[a])) hi[a] = Math.max(r[a] + r[a + 2], Math.min(hi[a], o[a]));
      }
    });
    return [lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1], rank[i]];
  });
}
