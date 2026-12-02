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
// 书页上每一处的点击区：比字大一圈好点；挨得近的从两边字的正中间分开，不互相压（tools/check.mjs 核对点中间就是它）
const PAD = [0.018, 0.011];
export function tapBoxes(spots) {
  const raw = spots.map(s => s.b), jump = spots.map(s => spotId(s).startsWith('go:'));
  return raw.map((r, i) => {
    if (jump[i]) return r;
    const lo = [r[0] - PAD[0], r[1] - PAD[1]], hi = [r[0] + r[2] + PAD[0], r[1] + r[3] + PAD[1]];
    raw.forEach((o, j) => {
      if (j === i || jump[j]) return;
      // 在横、竖里隔得更开的那个方向上分界
      const gap = a => Math.max(o[a] - r[a] - r[a + 2], r[a] - o[a] - o[a + 2]);
      const a = gap(0) / PAD[0] > gap(1) / PAD[1] ? 0 : 1;
      if (gap(a) >= 2 * PAD[a]) return;
      if (o[a] + o[a + 2] / 2 >= r[a] + r[a + 2] / 2) hi[a] = Math.min(hi[a], (r[a] + r[a + 2] + o[a]) / 2);
      else lo[a] = Math.max(lo[a], (r[a] + o[a] + o[a + 2]) / 2);
    });
    return [lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]];
  });
}
