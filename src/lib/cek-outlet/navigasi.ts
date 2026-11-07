import type { Titik } from "./rute";

// Google Maps URLs (developers.google.com/maps/documentation/urls/get-started):
// waypoints maks 3 di browser HP (9 di tempat lain), dipisah "|"; origin kosong = lokasi perangkat;
// URL maks 2.048 karakter. Dipakai aman untuk HP: 3 waypoint + 1 tujuan = 4 outlet sekaligus.
export const MAKS_TUJUAN_NAVIGASI = 4;

const koordinat = (t: Titik) => `${t.lat.toFixed(6)},${t.lng.toFixed(6)}`;

export function urlArah(t: Titik): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${koordinat(t)}`;
}

/** Rute multi-titik: tujuan = titik terakhir, waypoint = titik sebelumnya (maks 4 titik). */
export function urlNavigasiSemua(titik: Titik[]): string | null {
  const pakai = titik.slice(0, MAKS_TUJUAN_NAVIGASI);
  if (pakai.length === 0) return null;
  const tujuan = pakai[pakai.length - 1];
  const singgah = pakai.slice(0, -1);
  const q = new URLSearchParams({ api: "1", destination: koordinat(tujuan) });
  if (singgah.length > 0) q.set("waypoints", singgah.map(koordinat).join("|"));
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}
