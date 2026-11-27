/* =========================================================
   «Наше время вместе» — Service Worker
   Стратегия: Cache First (кэшируем файлы приложения для офлайн).
   ========================================================= */

const CACHE_NAME = 'our-time-v3';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Установка: кладём приложение в кэш
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

// Активация: удаляем старые кэши
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Запросы: Cache First, при отсутствии — запрос в сеть
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Навигационные запросы: сначала кэш (index.html), при отсутствии — сеть
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => cached || fetch(request))
    );
    return;
  }

  // Cache First для остальных ресурсов (файлы приложения и шрифты)
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;

      return fetch(request)
        .then((response) => {
          // Кэшируем успешные ответы (дополнительно)
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => {
          // Если офлайн и не в кэше — возвращаем заглушку для навигации
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});
