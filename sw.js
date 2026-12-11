// QithLab Service Worker — Cache Offline PWA Penuh (v2)
// Letakkan file sw.js ini di folder root hosting (satu folder dengan index.html)
const CACHE_NAME = 'qithlab-offline-v2';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

const CDN_ASSETS = [
  'https://cdn.tailwindcss.com/3.4.17',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/dist/mp4-muxer.min.js',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js',
  'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js',
  'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js'
];

// Domain pustaka eksternal yang diizinkan masuk cache lokal saat diakses (termasuk OCR Tesseract & font)
const CACHEABLE_HOSTS = [
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'tessdata.projectnaptha.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache aset inti lokal
      await Promise.allSettled(
        CORE_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
      );
      // Pre-cache seluruh pustaka CDN agar 100% siap offline sejak kunjungan pertama
      await Promise.allSettled(
        CDN_ASSETS.map(async (url) => {
          try {
            const resp = await fetch(url, { mode: 'cors' });
            if (resp && resp.ok) await cache.put(url, resp);
          } catch (_) {
            // Fallback mode no-cors untuk pustaka yang tidak mengirim header CORS lengkap
            try {
              const opaque = await fetch(url, { mode: 'no-cors' });
              if (opaque) await cache.put(url, opaque);
            } catch (_) {}
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Abaikan blob:, data:, chrome-extension: — data pasien/file lokal tidak pernah lewat SW
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableCdn = CACHEABLE_HOSTS.includes(url.hostname);

  // 1. Halaman HTML (Navigasi): Network-First agar pembaruan web otomatis masuk, fallback cache saat offline
  if (isSameOrigin && (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html'))) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return resp;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html') || caches.match('./')))
    );
    return;
  }

  // 2. Pustaka CDN, OCR Tesseract/traineddata, Font, & aset statis lokal: Cache-First
  if (isSameOrigin || isCacheableCdn) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp && (resp.ok || resp.type === 'opaque')) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return resp;
        });
      })
    );
  }
});
