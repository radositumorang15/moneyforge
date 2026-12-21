/* Service worker MoneyForge — Web Push (FR-N2) + PWA offline (FR-A4).
   - Push & klik notifikasi: perilaku Batch C dipertahankan.
   - Cache shell: navigasi network-first, jatuh ke cache halaman yang
     pernah dibuka, lalu halaman /offline.
   - Aset statis Next (/_next/static, ikon): cache-first.
   - API baca (GET dashboard/transaksi/dompet/kategori/laporan/
     investasi/anggaran): network-first, jatuh ke cache terakhir agar
     bisa dibaca offline. Mutasi tidak pernah di-cache; antrean
     transaksi offline ditangani IndexedDB di aplikasi.
   Catatan privasi: cache berisi data akun di perangkat ini; aktifkan
   kunci PIN di Pengaturan untuk perangkat bersama. */

const CACHE_VERSION = "duitku-v2";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const API_CACHE = `${CACHE_VERSION}-api`;
const PRECACHE_URLS = ["/offline", "/icon-192.png", "/icon-512.png", "/icon.svg"];

const CACHEABLE_API_PREFIXES = [
  "/api/dashboard",
  "/api/transactions",
  "/api/wallets",
  "/api/categories",
  "/api/reports",
  "/api/investments",
  "/api/budgets",
  "/api/notifications",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigasi halaman: network-first -> cache -> /offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL_CACHE);
          return (
            (await cache.match(req, { ignoreSearch: true })) ||
            (await cache.match("/offline")) ||
            Response.error()
          );
        })
    );
    return;
  }

  // API baca: network-first -> cache terakhir (baca offline).
  if (CACHEABLE_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(API_CACHE);
          const cached = await cache.match(req, { ignoreSearch: false });
          if (cached) return cached;
          return new Response(
            JSON.stringify({ error: "Offline: data belum tersimpan di perangkat." }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        })
    );
    return;
  }

  // Aset statis: cache-first, isi cache dari jaringan bila belum ada.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icon") ||
    url.pathname === "/apple-touch-icon.png" ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          })
      )
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "MoneyForge", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "MoneyForge";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag || "moneyforge",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.navigate(url).catch(() => {});
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      })
  );
});
