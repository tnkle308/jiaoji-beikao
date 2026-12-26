/* 离线缓存：添加到主屏幕后断网也能打开（题库本身缓存在 IndexedDB 中） */
const CACHE = 'jjbk-v34';
const ASSETS = [
  './', './index.html', './manifest.json', './css/app.css?v=34',
  './data/knowledge.js?v=34', './data/sample.js?v=34', './data/cards-edu.js?v=34', './data/cards-psy.js?v=34', './data/cards-law.js?v=34', './data/course.js?v=34', './data/course-map.js?v=34',
  './js/fsrs.js?v=34', './js/store.js?v=34', './js/fixbank.js?v=34', './js/engine.js?v=34', './js/files.js?v=34', './js/sync.js?v=34', './js/trend.js?v=34', './js/final.js?v=34', './js/app.js?v=34',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'jjbk-lib').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // 课件阅读器（PDF.js，固定版本）：缓存优先，下载一次后断网也能看课件
  if (e.request.method === 'GET' && url.host === 'cdnjs.cloudflare.com' && url.pathname.includes('/pdf.js/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open('jjbk-lib').then(c => c.put(e.request, copy)); } return r; })));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 远程题库下载不经过缓存
  // 网络优先：联网时总是拿最新版本，断网时用缓存
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: false }).then(r => r || caches.match('./index.html')))
  );
});
