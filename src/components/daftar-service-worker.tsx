"use client";

import { useEffect } from "react";

// Mendaftarkan /sw.js (hanya cache aset statis) agar aplikasi bisa dipasang
// ke layar utama. Hanya di produksi: di `next dev` aset tidak ber-hash.
export function DaftarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Gagal daftar tidak mengganggu aplikasi; cukup tanpa mode pasang.
    });
  }, []);
  return null;
}
