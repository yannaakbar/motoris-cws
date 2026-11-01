import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
