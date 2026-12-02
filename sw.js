// 离线可用：页面和课本内容先走网络（有网就是最新版），读音、字体、打分模型下过一次就从本机读
const SHELL = 'shell-v1', HEAVY = 'heavy-v1';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/words.js', 'js/data.js', 'js/store.js', 'js/sound.js', 'js/rec.js', 'js/asr.js', 'js/asr-worker.js', 'js/scorer.js', 'data/book.json', 'manifest.webmanifest', 'fonts/andika-400.woff2', 'fonts/andika-700.woff2', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, HEAVY].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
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
  if (/\/(audio|vendor|models|fonts)\//.test(url.pathname)) {
    e.respondWith(caches.open(HEAVY).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return coi(hit);
      const res = await fetch(e.request);
      if (res.ok && res.status === 200) c.put(e.request, res.clone());
      return coi(res);
    }));
    return;
  }
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); }
    return coi(res);
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => coi(r) || caches.match('index.html').then(coi))));
});
