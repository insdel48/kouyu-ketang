// 把 tools/book-src/web/NN.webp（以及 tools/book-src/patch/ 里贴过补丁的页）加密成 book/NN.bin，只有家庭钥匙能解。
// 钥匙存在 tools/.book-key（不进仓库，丢了就重新生成并重发家庭链接）。用法：node tools/book-encrypt.mjs
import fs from 'fs';
import { webcrypto as C } from 'crypto';
const keyFile = 'tools/.book-key';
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, Buffer.from(C.getRandomValues(new Uint8Array(32))).toString('base64url'));
const raw = fs.readFileSync(keyFile, 'utf8').trim();
const key = await C.subtle.importKey('raw', Buffer.from(raw, 'base64url'), 'AES-GCM', false, ['encrypt']);
async function enc(buf) {
  const iv = C.getRandomValues(new Uint8Array(12));
  return Buffer.concat([Buffer.from(iv), Buffer.from(await C.subtle.encrypt({ name: 'AES-GCM', iv }, key, buf))]);
}
fs.mkdirSync('book', { recursive: true });
fs.writeFileSync('data/key-check.bin', await enc(Buffer.from('kouyu')));
let total = 0;
for (let n = 1; n <= 57; n++) {
  const f = `${String(n).padStart(2, '0')}.webp`;
  const src = fs.existsSync(`tools/book-src/patch/${f}`) ? `tools/book-src/patch/${f}` : `tools/book-src/web/${f}`;
  const out = await enc(fs.readFileSync(src));
  fs.writeFileSync(`book/${f.replace('.webp', '.bin')}`, out); total += out.length;
}
console.log('加密完成 57 页，共', Math.round(total / 1024), 'KB；家庭链接：https://insdel48.github.io/kouyu-ketang/#k=' + raw);
