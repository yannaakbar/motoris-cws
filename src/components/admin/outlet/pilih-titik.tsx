"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { PUSAT_BAWAAN } from "@/lib/validasi/outlet";
import { buatPeta, WARNA } from "./peta-dasar";

const ikon = L.divIcon({
  className: "",
  iconSize: [28, 28],
  iconAnchor: [14, 28],
  html: `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 2C7.6 2 4 5.5 4 9.9 4 15.5 12 22 12 22s8-6.5 8-12.1C20 5.5 16.4 2 12 2z" fill="${WARNA.hitam}" stroke="${WARNA.kuning}" stroke-width="2"/><circle cx="12" cy="10" r="3" fill="${WARNA.kuning}"/></svg>`,
});

const bulat = (n: number) => Math.round(n * 1e6) / 1e6;

/** Mini-peta: geser penanda atau ketuk peta untuk memilih titik GPS outlet. */
export function PilihTitik({
  lat,
  lng,
  onUbah,
  nonaktif,
}: {
  lat: number | null;
  lng: number | null;
  onUbah: (lat: number, lng: number) => void;
  nonaktif?: boolean;
}) {
  const elemen = useRef<HTMLDivElement>(null);
  const peta = useRef<L.Map | null>(null);
  const penanda = useRef<L.Marker | null>(null);
  const onUbahRef = useRef(onUbah);
  const nonaktifRef = useRef(nonaktif);

  useEffect(() => {
    onUbahRef.current = onUbah;
    nonaktifRef.current = nonaktif;
  });

  useEffect(() => {
    if (!elemen.current) return;
    // Roda mouse tidak menzoom peta agar halaman form tetap bisa digulir; zoom lewat tombol +/− atau cubit.
    const p = buatPeta(elemen.current, PUSAT_BAWAAN, 13, { scrollWheelZoom: false });
    peta.current = p;
    const pasang = (ll: L.LatLng) => {
      if (nonaktifRef.current) return;
      onUbahRef.current(bulat(ll.lat), bulat(ll.lng));
    };
    p.on("click", (e: L.LeafletMouseEvent) => pasang(e.latlng));
    return () => {
      p.remove();
      peta.current = null;
      penanda.current = null;
    };
  }, []);

  // Sinkronkan penanda dengan nilai form (mis. setelah "Ambil lokasi HP" atau ketik manual).
  useEffect(() => {
    const p = peta.current;
    if (!p) return;
    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      penanda.current?.remove();
      penanda.current = null;
      return;
    }
    if (!penanda.current) {
      penanda.current = L.marker([lat, lng], { icon: ikon, draggable: true, autoPan: true })
        .on("dragend", (e) => {
          const ll = (e.target as L.Marker).getLatLng();
          if (nonaktifRef.current) return;
          onUbahRef.current(bulat(ll.lat), bulat(ll.lng));
        })
        .addTo(p);
      p.setView([lat, lng], Math.max(p.getZoom(), 17));
    } else {
      penanda.current.setLatLng([lat, lng]);
      if (!p.getBounds().contains([lat, lng])) p.panTo([lat, lng]);
    }
  }, [lat, lng]);

  return <div ref={elemen} className="isolate h-64 w-full overflow-hidden rounded-lg border md:h-80" aria-label="Peta pilih titik GPS" />;
}
