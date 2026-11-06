// Service worker minimal Motoris CWS.
// HANYA meng-cache aset statis publik yang namanya ber-hash/tetap:
//   /_next/static/*  (JS, CSS, font — immutable)
//   /icons/*         (ikon PWA)
// Halaman, data RSC, Server Action, API, dan /cetak TIDAK pernah disentuh:
// semuanya butuh login dan harus selalu diambil dari server.
// Bagian bawah: penerima notifikasi Web Push (tidak menyimpan apa pun ke cache).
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

// ---------- Notifikasi Web Push (Langkah 15b, keputusan No. 31) ----------
// Payload dari server (src/lib/notifikasi/teks.ts): { judul, isi, url, tag }.
// Hanya path internal yang dibuka saat notifikasi diketuk.
function pathAman(url) {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : "/";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { isi: event.data ? event.data.text() : "" };
  }
  const judul = data.judul || "Motoris CWS";
  event.waitUntil(
    self.registration.showNotification(judul, {
      body: data.isi || "",
      icon: "/icons/ikon-192.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: pathAman(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const tujuan = new URL(pathAman(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const daftar = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Pakai tab aplikasi yang sudah terbuka: fokus lalu pindah ke halaman tujuan.
      for (const klien of daftar) {
        if (new URL(klien.url).origin !== self.location.origin) continue;
        try {
          const terfokus = await klien.focus();
          if ("navigate" in terfokus) await terfokus.navigate(tujuan);
          return;
        } catch {
          // Lanjut: buka jendela baru.
        }
      }
      await self.clients.openWindow(tujuan);
    })(),
  );
});
