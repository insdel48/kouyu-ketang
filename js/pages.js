// 课本页面图片：发布的是加密文件 book/NN.bin（前 12 字节是 IV，后面是 AES-GCM 密文），
// 只有带“家庭钥匙”的链接（…/#k=钥匙）打开过的设备能解开看；钥匙存在本机，不会发到服务器。
const K = 'kouyu.bookkey';
let keyP = null;
const urls = new Map();

const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pad = n => String(n).padStart(2, '0');
export const pageFile = n => `book/${pad(n)}.bin`;

async function importKey(raw) {
  return crypto.subtle.importKey('raw', b64u(raw), 'AES-GCM', false, ['decrypt']);
}
async function decrypt(key, buf) {
  const u = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
}

// 链接里带了钥匙：先用 book/check.bin 验证，对了才存下，然后把钥匙从地址栏去掉
export async function takeKeyFromLink() {
  const m = location.hash.match(/^#k=([A-Za-z0-9_-]{40,})/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const key = await importKey(m[1]);
    const txt = new TextDecoder().decode(await decrypt(key, await (await fetch('book/check.bin')).arrayBuffer()));
    if (txt !== 'kouyu') throw new Error('bad');
    try { localStorage.setItem(K, m[1]); } catch {}
    keyP = Promise.resolve(key);
    return true;
  } catch { return false; }
}

export function hasKey() {
  try { return !!localStorage.getItem(K); } catch { return false; }
}
function getKey() {
  if (!keyP) {
    let raw = null; try { raw = localStorage.getItem(K); } catch {}
    keyP = raw ? importKey(raw) : Promise.reject(new Error('nokey'));
  }
  return keyP;
}

// 第 n 页（电子书页码 1–57）的图片地址（解密后的本地 blob）
export function pageUrl(n) {
  if (!urls.has(n)) {
    urls.set(n, (async () => {
      const res = await fetch(pageFile(n));
      if (!res.ok) throw new Error('page ' + n);
      const plain = await decrypt(await getKey(), await res.arrayBuffer());
      return URL.createObjectURL(new Blob([plain], { type: 'image/webp' }));
    })().catch(e => { urls.delete(n); throw e; }));
  }
  return urls.get(n);
}

// 空闲时把整本书依次下载下来（后台脚本会存到本机），之后翻页不用等、不联网也能看
let prefetching = false;
export async function prefetchAll(total, first = []) {
  if (prefetching || !hasKey()) return;
  prefetching = true;
  const order = [...new Set([...first, ...Array.from({ length: total }, (_, i) => i + 1)])];
  for (const n of order) {
    try { await fetch(pageFile(n)); } catch { break; }
  }
}
