// 课本内容和音频文件名。lineKey/wordKey 必须和 tools/items.py 一致（tools/check.mjs 核对）
export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const lineKey = (les, i) => `${les.id}-${i}`;
export const wordKey = w => 'w-' + slug(w.en);
export const exKey = w => 'x-' + slug(w.en);
export let book;
export async function loadBook() {
  book = await (await fetch('data/book.json')).json();
  return book;
}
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
