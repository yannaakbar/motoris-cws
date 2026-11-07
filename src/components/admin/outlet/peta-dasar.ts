// Hanya diimpor oleh komponen peta yang dimuat dinamis (ssr: false): Leaflet butuh `window`.
import "leaflet/dist/leaflet.css";
import L from "leaflet";

export const WARNA = {
  hitam: "#09090b",
  kuning: "#facc15",
  abu: "#a1a1aa",
  biru: "#2563eb",
  // Warna status cek outlet (sama dengan token success/warning/destructive, bukan kuning merek).
  hijau: "#16a34a",
  oranye: "#f97316",
  merah: "#dc2626",
} as const;

/** Peta dasar OpenStreetMap (atribusi wajib). */
export function buatPeta(elemen: HTMLElement, pusat: [number, number], zoom: number, opsi: L.MapOptions = {}): L.Map {
  const peta = L.map(elemen, { preferCanvas: true, zoomControl: true, attributionControl: true, ...opsi }).setView(pusat, zoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  }).addTo(peta);
  return peta;
}

/** Penanda posisi HP (titik biru). */
export function penandaPosisi(latlng: L.LatLngExpression): L.CircleMarker {
  return L.circleMarker(latlng, { radius: 8, color: "#fff", weight: 3, fillColor: WARNA.biru, fillOpacity: 1 });
}
