"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { Crosshair } from "lucide-react";
import { buatPeta, penandaPosisi, WARNA } from "@/components/admin/outlet/peta-dasar";
import { Button } from "@/components/ui/button";
import type { ItemCek, StatusItem } from "@/lib/validasi/cek-outlet";
import { PUSAT_BAWAAN } from "@/lib/validasi/outlet";
import type { Posisi } from "./use-posisi";

const WARNA_STATUS: Record<StatusItem, string> = {
  belum: WARNA.abu,
  sudah_dicek: WARNA.hijau,
  tutup: WARNA.oranye,
  tidak_ditemukan: WARNA.merah,
};

/**
 * Peta daftar cek: titik bernomor urutan kunjungan, warna status (abu/hijau/oranye/merah),
 * posisi admin (biru + lingkar akurasi), garis putus-putus rute outlet yang belum dicek.
 */
export function PetaCek({
  item,
  posisi,
  terpilihId,
  onPilih,
}: {
  item: ItemCek[];
  posisi: Posisi | null;
  terpilihId: string | null;
  onPilih: (id: string) => void;
}) {
  const elemen = useRef<HTMLDivElement>(null);
  const peta = useRef<L.Map | null>(null);
  const lapisan = useRef<L.LayerGroup | null>(null);
  const penanda = useRef<{ titik: L.CircleMarker; akurasi: L.Circle } | null>(null);
  const sudahFit = useRef(false);
  const onPilihRef = useRef(onPilih);

  useEffect(() => {
    onPilihRef.current = onPilih;
  }, [onPilih]);

  useEffect(() => {
    if (!elemen.current) return;
    // Maksimal 100 titik: renderer SVG cukup, dan menghindari galat redraw canvas Leaflet
    // ("reading 'clearRect'") saat peta dilepas sementara gambar ulang masih tertunda.
    const p = buatPeta(elemen.current, PUSAT_BAWAAN, 13, { preferCanvas: false });
    peta.current = p;
    lapisan.current = L.layerGroup().addTo(p);
    return () => {
      p.remove();
      peta.current = null;
      lapisan.current = null;
      penanda.current = null;
      sudahFit.current = false;
    };
  }, []);

  // Titik outlet & garis rute.
  useEffect(() => {
    const p = peta.current;
    const lap = lapisan.current;
    if (!p || !lap) return;
    lap.clearLayers();
    const belum = item.filter((i) => i.status === "belum").map((i) => [i.outlet.lat, i.outlet.lng] as [number, number]);
    if (belum.length > 1) L.polyline(belum, { color: WARNA.hitam, weight: 2, opacity: 0.5, dashArray: "6 6" }).addTo(lap);
    item.forEach((i, idx) => {
      const pilih = i.id === terpilihId;
      const ukuran = pilih ? 34 : 28;
      L.marker([i.outlet.lat, i.outlet.lng], {
        icon: L.divIcon({
          className: "",
          iconSize: [ukuran, ukuran],
          html: `<div style="background:${WARNA_STATUS[i.status]};border-color:${pilih ? WARNA.kuning : "#fff"}" class="flex size-full items-center justify-center rounded-full border-[3px] text-xs font-bold ${i.status === "belum" || i.status === "tutup" ? "text-zinc-950" : "text-white"} shadow">${idx + 1}</div>`,
        }),
        zIndexOffset: pilih ? 1000 : 0,
        title: i.outlet.nama_outlet,
      })
        .on("click", () => onPilihRef.current(i.id))
        .addTo(lap);
    });
    if (!sudahFit.current && item.length > 0) {
      sudahFit.current = true;
      p.fitBounds(L.latLngBounds(item.map((i) => [i.outlet.lat, i.outlet.lng] as [number, number])), {
        padding: [32, 32],
        maxZoom: 16,
        animate: false,
      });
    }
  }, [item, terpilihId]);

  // Posisi admin.
  useEffect(() => {
    const p = peta.current;
    if (!p || !posisi) return;
    const ll: L.LatLngExpression = [posisi.lat, posisi.lng];
    if (penanda.current) {
      penanda.current.titik.setLatLng(ll);
      penanda.current.akurasi.setLatLng(ll).setRadius(posisi.akurasi);
    } else {
      const akurasi = L.circle(ll, { radius: posisi.akurasi, color: WARNA.biru, weight: 1, fillOpacity: 0.1, interactive: false }).addTo(p);
      penanda.current = { titik: penandaPosisi(ll).addTo(p), akurasi };
    }
  }, [posisi]);

  return (
    <div className="relative isolate h-[60dvh] min-h-80 overflow-hidden rounded-lg border">
      <div ref={elemen} className="size-full" aria-label="Peta daftar cek" />
      <Button
        type="button"
        variant="secondary"
        disabled={!posisi}
        onClick={() => posisi && peta.current?.flyTo([posisi.lat, posisi.lng], Math.max(peta.current.getZoom(), 16))}
        className="absolute top-3 right-3 z-[1000] h-11 shadow-md"
      >
        <Crosshair /> Posisi saya
      </Button>
    </div>
  );
}
