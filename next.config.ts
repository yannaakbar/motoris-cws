import type { NextConfig } from "next";

// Header keamanan dasar untuk semua respons (portabel: dibaca `next start` di host mana pun).
// Permissions-Policy: aplikasi belum memakai kamera, mikrofon, lokasi, atau pembayaran.
// Fase 2 (4.14/4.15 foto & lokasi outlet) perlu `camera=(self)` dan `geolocation=(self)`.
const headerKeamanan = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: headerKeamanan },
      {
        // Service worker selalu diperiksa ulang agar versi baru cepat dipakai.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  // cacheComponents sengaja tidak dinyalakan: semua halaman bergantung pada
  // cookie sesi Supabase (render dinamis per request).
  // Izinkan akses dev dari HP lewat IP jaringan lokal. Hanya dipakai `next dev`.
  allowedDevOrigins: ["192.168.1.5", "192.168.*.*"],
  // Unggah gambar aset slip (maks. 1 MB) lewat Server Action; batas bawaan 1 MB belum termasuk overhead form.
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
