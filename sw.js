/* 离线缓存：添加到主屏幕后断网也能打开（题库本身缓存在 IndexedDB 中） */
const CACHE = 'jjbk-v12';
const ASSETS = [
  './', './index.html', './manifest.json', './css/app.css?v=12',
  './data/knowledge.js?v=12', './data/sample.js?v=12', './data/cards-edu.js?v=12', './data/cards-psy.js?v=12', './data/cards-law.js?v=12', './data/course.js?v=12',
  './js/fsrs.js?v=12', './js/store.js?v=12', './js/engine.js?v=12', './js/app.js?v=12',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 远程题库下载不经过缓存
  // 网络优先：联网时总是拿最新版本，断网时用缓存
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: false }).then(r => r || caches.match('./index.html')))
  );
});
