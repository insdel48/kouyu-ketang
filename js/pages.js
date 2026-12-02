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
// 微信里打开的先留着：微信里存的别的浏览器看不到，家长点“在浏览器打开”时钥匙还要跟着地址走
export const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
export async function takeKeyFromLink() {
  const m = location.hash.match(/^#k=([A-Za-z0-9_-]{40,})/);
  if (!m) return null;
  if (!inWeChat) history.replaceState(null, '', location.pathname + location.search);
  return takeKey(m[1]);
}
// 从桌面图标打开、存的东西和浏览器不通时：把复制好的家庭链接粘贴进来
// 装书时正好没网：先记着，连上网自己装
const P = 'kouyu.pendingkey';
export function takePendingKey() {
  let raw = null; try { raw = localStorage.getItem(P); } catch {}
  return raw && !checking ? takeKey(raw) : Promise.resolve(null);
}
export const takeKeyFromText = t => { const m = String(t).match(/[#?&]k=([A-Za-z0-9_-]{40,})/); return m ? takeKey(m[1]) : Promise.resolve(null); };
// 返回 true 装好了；'mem' 这次能看、但这个窗口记不住；false 钥匙不对；'net' 没连上网，验不了；null 没有要装的，或又来了更新的一把
let keySeq = 0, checking = 0;
async function takeKey(raw) {
  const my = ++keySeq, late = () => my !== keySeq;  // 只认最后一次
  try { localStorage.setItem(P, raw); } catch {}
  let buf;
  checking++;
  try {
    const r = await fetch('data/key-check.bin', { cache: 'no-cache' });
    if (!r.ok) throw new Error('check ' + r.status);
    buf = await r.arrayBuffer();
    if (buf.byteLength !== 33) throw new Error('check size');  // 拿到的不是那个文件（没网时后台脚本会拿首页顶上）
  } catch { return late() ? null : 'net'; } finally { checking--; }
  let key = null;
  try {
    const k = await importKey(raw);
    if (new TextDecoder().decode(await decrypt(k, buf)) === 'kouyu') key = k;
  } catch {}
  if (late()) return null;
  try { localStorage.removeItem(P); } catch {}
  if (!key) return false;
  keyP = Promise.resolve(key);
  try { localStorage.setItem(K, raw); } catch { return 'mem'; }  // 这个窗口存不住，这次照样能看
  navigator.storage?.persist?.().catch(() => {});  // 请系统别因为久不用就清掉课本和星星
  return true;
}

// 钥匙只在内存里（这个窗口存不住）：这时不能刷新页面
export function keyOnlyInMemory() {
  try { return !!keyP && !localStorage.getItem(K); } catch { return !!keyP; }
}
export function hasKey() {
  if (keyP) return true;
  try { return !!localStorage.getItem(K); } catch { return false; }
}
function getKey() {
  if (!keyP) {
    let raw = null; try { raw = localStorage.getItem(K); } catch {}
    if (!raw) return Promise.reject(new Error('nokey'));
    keyP = importKey(raw);
  }
  return keyP;
}

// 第 n 页（电子书页码 1–57）的图片地址（解密后的本地 blob）
export function pageUrl(n) {
  if (!urls.has(n)) {
    urls.set(n, (async () => {
      const key = await getKey();
      const load = async opt => {
        const res = await fetch(pageFile(n), opt);
        if (!res.ok) throw new Error('page ' + n);
        const buf = await res.arrayBuffer();
        return decrypt(key, buf).catch(() => null);
      };
      let plain = await load();
      if (!plain && navigator.onLine !== false) {  // 本机存的是用旧钥匙加密的、或存坏了：扔掉重新下
        for (const c of await caches.keys()) await (await caches.open(c)).delete(pageFile(n));
        plain = await load({ cache: 'reload' });
      }
      if (!plain) throw new Error('page ' + n);
      return URL.createObjectURL(new Blob([plain], { type: 'image/webp' }));
    })().catch(e => { urls.delete(n); throw e; }));
  }
  return urls.get(n);
}

// 空闲时把整本书和全部读音依次下载下来（后台脚本会存到本机），之后翻页、点读都不用等，不联网也能用。断了网，连上再接着下
let prefetching = false, fetched = new Set();
export async function prefetchAll(files) {
  if (prefetching || !hasKey() || navigator.connection?.saveData) return;
  prefetching = true;
  try {
    for (const f of files) { if (fetched.has(f)) continue;
      if (!await caches.match(f)) { const r = await fetch(f, { priority: 'low' }); if (!r.ok) throw new Error(f); }
      fetched.add(f); }
  } catch {  // 没下成的不算下过：连上网、或过一会儿接着下
    const again = () => { clearTimeout(t); removeEventListener('online', again); prefetchAll(files); };
    const t = setTimeout(again, 60000);
    addEventListener('online', again);
  }
  prefetching = false;
}
