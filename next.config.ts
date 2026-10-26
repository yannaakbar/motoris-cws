import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents sengaja tidak dinyalakan: semua halaman bergantung pada
  // cookie sesi Supabase (render dinamis per request).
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
