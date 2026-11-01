// Service worker minimal Motoris CWS.
// HANYA meng-cache aset statis publik yang namanya ber-hash/tetap:
//   /_next/static/*  (JS, CSS, font — immutable)
//   /icons/*         (ikon PWA)
// Halaman, data RSC, Server Action, API, dan /cetak TIDAK pernah disentuh:
// semuanya butuh login dan harus selalu diambil dari server.
const CACHE = "motoris-statis-v1";
// Setiap deploy menghasilkan nama file baru; batasi jumlah entri agar cache lama tidak menumpuk.
const MAKS_ENTRI = 300;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((kunci) => Promise.all(kunci.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function asetStatis(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/"))
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode === "navigate") return;
  const url = new URL(req.url);
  if (!asetStatis(url)) return; // biarkan browser menangani seperti biasa

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const tersimpan = await cache.match(req);
      if (tersimpan) return tersimpan;
      const res = await fetch(req);
      if (res.ok && res.type === "basic") {
        await cache.put(req, res.clone());
        const kunci = await cache.keys();
        // cache.keys() urut sesuai waktu simpan: hapus yang paling lama.
        await Promise.all(kunci.slice(0, Math.max(0, kunci.length - MAKS_ENTRI)).map((k) => cache.delete(k)));
      }
      return res;
    }),
  );
});
