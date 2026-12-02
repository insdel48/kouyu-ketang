// 离线可用：页面和课本内容先走网络（有网就是最新版），读音、字体、打分模型下过一次就从本机读
const SHELL = 'shell-v7', HEAVY = 'heavy-v1', MEDIA = 'media-v1', ASR = 'asr-v2';
const VENDOR = ['/vendor/ort.wasm.min.mjs', '/vendor/ort-wasm-simd-threaded.mjs', '/vendor/ort-wasm-simd-threaded.wasm'];
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/words.js', 'js/data.js', 'js/store.js', 'js/sound.js', 'js/rec.js', 'js/rec-worklet.js', 'js/asr.js', 'js/asr-worker.js', 'js/scorer.js', 'js/fbank.js', 'js/reader.js', 'js/pages.js', 'js/motion.js', 'js/awake.js', 'js/book3d.js', 'js/sheet.js', 'data/book.json', 'data/pieces.json', 'manifest.webmanifest', 'fonts/andika-400.woff2', 'fonts/andika-700.woff2', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, HEAVY, MEDIA, ASR].includes(k)).map(k => caches.delete(k))))
  // 换下来的旧识别库删掉；新的可能已经由上一版存在这里了，留着
  .then(() => caches.open(HEAVY)).then(c => c.keys().then(ks => Promise.all(ks.filter(r => !VENDOR.some(v => r.url.endsWith(v))).map(r => c.delete(r)))))
  .then(() => self.clients.claim())); });
// 加上跨源隔离的响应头，打分才能多线程跑（GitHub Pages 自己不能设响应头）
function coi(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // 识别库：下过一次就一直用本机的（很大，内容不变）。打分模型从魔搭下载，js/asr-worker.js 自己存进 ASR 这个缓存（这里不删它）
  if (/\/vendor\//.test(url.pathname)) {
    e.respondWith(caches.open(HEAVY).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return coi(hit);
      const res = await fetch(e.request);
      if (res.ok && res.status === 200) c.put(e.request, res.clone());
      return coi(res);
    }));
    return;
  }
  // 验钥匙用的：总要最新的，不从本机拿
  if (url.pathname.endsWith('/key-check.bin')) return;
  // 读音、课本页面（加密的）、图片、字体：先用本机的（点了马上响），同时在后台取新的，读音重新生成后下次就是新的
  if (/\/(audio|icons|fonts|book)\//.test(url.pathname)) {
    e.respondWith(caches.open(MEDIA).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request).then(res => { if (res.ok && res.status === 200) c.put(e.request, res.clone()); return res; });
      if (hit) { e.waitUntil(fresh.catch(() => {})); return coi(hit); }
      return coi(await fresh);
    }));
    return;
  }
  // 页面和课本：每次都向服务器确认有没有新版（不吃浏览器的 10 分钟缓存），没网才用本机的
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); }
    return coi(res);
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => coi(r) || caches.match('index.html').then(coi))));
});
