"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Posisi = { lat: number; lng: number; akurasi: number; waktu: number };

const UMUR_MAKS_MS = 30_000;
const BATAS_TUNGGU_MS = 15_000;

function pesanGalat(e: GeolocationPositionError): string {
  return e.code === e.PERMISSION_DENIED
    ? "Izin lokasi ditolak"
    : e.code === e.TIMEOUT
      ? "Lokasi tidak didapat (waktu habis)"
      : "Lokasi tidak tersedia";
}

const dariGeo = (p: GeolocationPosition): Posisi => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  akurasi: p.coords.accuracy,
  waktu: Date.now(),
});

/**
 * Posisi HP admin terus dipantau (watchPosition, akurasi tinggi) selama halaman detail cek terbuka.
 * `ambilSegar` dipakai saat simpan hasil: posisi terakhir bila umurnya ≤ 30 detik, selain itu
 * getCurrentPosition (batas 15 detik). Gagal → { galat } agar hasil tetap bisa disimpan tanpa GPS.
 */
export function usePosisi() {
  const [posisi, setPosisi] = useState<Posisi | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const terakhir = useRef<Posisi | null>(null);

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setGalat("Browser tidak mendukung lokasi"));
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const baru = dariGeo(p);
        terakhir.current = baru;
        setPosisi(baru);
        setGalat(null);
      },
      (e) => setGalat(pesanGalat(e)),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const ambilSegar = useCallback((): Promise<{ posisi: Posisi } | { galat: string }> => {
    const p = terakhir.current;
    if (p && Date.now() - p.waktu <= UMUR_MAKS_MS) return Promise.resolve({ posisi: p });
    if (!("geolocation" in navigator)) return Promise.resolve({ galat: "Browser tidak mendukung lokasi" });
    return new Promise((selesai) => {
      navigator.geolocation.getCurrentPosition(
        (g) => {
          const baru = dariGeo(g);
          terakhir.current = baru;
          setPosisi(baru);
          selesai({ posisi: baru });
        },
        (e) => selesai({ galat: pesanGalat(e) }),
        { enableHighAccuracy: true, timeout: BATAS_TUNGGU_MS, maximumAge: UMUR_MAKS_MS },
      );
    });
  }, []);

  return { posisi, galat, ambilSegar };
}
