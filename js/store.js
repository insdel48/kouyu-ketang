// 进度只存在这台设备的浏览器里：每句/每词的最好成绩
const K = 'kouyu.v1';
let s;
try { s = JSON.parse(localStorage.getItem(K)) || {}; } catch { s = {}; }
s.best ??= {}; s.last ??= {};
const save = () => { try { localStorage.setItem(K, JSON.stringify(s)); } catch {} };
export const best = key => s.best[key];
export function record(key, score) {
  const old = s.best[key];
  if (old == null || score > old) { s.best[key] = score; save(); return true; }
  return false;
}
export const get = (k, d) => s.last[k] ?? d;
export function set(k, v) { s.last[k] = v; save(); }
// 一组 key 的星星：都读过且平均 ≥85 三颗，≥70 两颗，读过一半以上一颗
export function stars(keys) {
  const got = keys.map(k => s.best[k]).filter(v => v != null);
  if (!got.length) return 0;
  const avg = got.reduce((a, b) => a + b, 0) / keys.length;
  if (got.length === keys.length && avg >= 85) return 3;
  if (got.length === keys.length && avg >= 70) return 2;
  return got.length * 2 >= keys.length ? 1 : 0;
}
