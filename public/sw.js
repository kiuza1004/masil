'use strict';

const CACHE_NAME = 'masil-v1.5.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './version.json',
  './icon.svg',
  './css/style.css',
  './js/versionInfo.js',
  './js/worldData.js',
  './js/manualData.js',
  './js/joystick.js',
  './js/renderer.js',
  './js/musicStats.js',
  './js/musicPlayer.js',
  './js/libraryReader.js',
  './js/communityStore.js',
  './js/adminHubStore.js',
  './js/mqttMini.js',
  './js/standaloneTransport.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// 네트워크 우선 전략 + 오디오 파일/외부 음원 저장소는 캐싱 제외 (기기 저장용량 보호)
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (
    url.pathname.includes('/api/') ||
    url.pathname.includes('/socket.io/') ||
    url.pathname.includes('/masil-music/') ||
    /\.(mp3|m4a|ogg|wav|aac|flac)$/i.test(url.pathname)
  ) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
