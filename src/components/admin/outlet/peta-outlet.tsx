"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import L from "leaflet";
import Supercluster from "supercluster";
import { Camera, Crosshair, Loader2, Navigation, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PUSAT_BAWAAN, urlArahGoogleMaps, type TitikOutlet } from "@/lib/validasi/outlet";
import { ambilLokasiHp } from "./lokasi-hp";
import { buatPeta, penandaPosisi, WARNA } from "./peta-dasar";

type PropTitik = { id: string; nama: string; kode: string | null; ada_foto: boolean };
type Terpilih = PropTitik & { lat: number; lng: number };

export type ModePilih = {
  /** id outlet yang sedang dipilih (digambar kuning berbingkai hitam) */
  pilihan: ReadonlySet<string>;
  /** id outlet yang sudah ada di daftar (tidak bisa dipilih lagi) */
  terkunci?: ReadonlySet<string>;
  onPilih: (t: { id: string; nama: string; kode: string | null }, pilih: boolean) => void;
};

// ±13.800 titik dikelompokkan di client dengan supercluster; yang digambar hanya klaster/titik
// di area layar (dihitung ulang tiap geser/zoom), sehingga peta tetap ringan di HP.
// Dengan `pilih` (modul 4.15), kartu titik menampilkan tombol Pilih/Batalkan, bukan Buka detail.
export function PetaOutlet({ titik, pilih }: { titik: TitikOutlet[]; pilih?: ModePilih }) {
  const elemen = useRef<HTMLDivElement>(null);
  const peta = useRef<L.Map | null>(null);
  const lapisan = useRef<L.LayerGroup | null>(null);
  const posisi = useRef<L.CircleMarker | null>(null);
  const [terpilih, setTerpilih] = useState<Terpilih | null>(null);
  const [mencari, setMencari] = useState(false);

  const indeks = useMemo(() => {
    const idx = new Supercluster<PropTitik>({ radius: 60, maxZoom: 17 });
    idx.load(
      titik.map(([id, lat, lng, nama, kode, ada_foto]) => ({
        type: "Feature" as const,
        properties: { id, nama, kode, ada_foto },
        geometry: { type: "Point" as const, coordinates: [lng, lat] },
      })),
    );
    return idx;
  }, [titik]);

  const gambar = useCallback(() => {
    const p = peta.current;
    const lap = lapisan.current;
    if (!p || !lap) return;
    const b = p.getBounds();
    const kumpulan = indeks.getClusters([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], Math.round(p.getZoom()));
    lap.clearLayers();
    for (const f of kumpulan) {
      const [lng, lat] = f.geometry.coordinates;
      const prop = f.properties as PropTitik & { cluster?: boolean; cluster_id?: number; point_count?: number };
      if (prop.cluster && prop.cluster_id !== undefined) {
        const jumlah = prop.point_count ?? 0;
        const ukuran = jumlah < 100 ? 34 : jumlah < 1000 ? 42 : 50;
        const label = jumlah >= 1000 ? `${(jumlah / 1000).toFixed(1).replace(".", ",")}rb` : String(jumlah);
        const id = prop.cluster_id;
        L.marker([lat, lng], {
          icon: L.divIcon({
            className: "",
            iconSize: [ukuran, ukuran],
            html: `<div class="flex size-full items-center justify-center rounded-full border-[3px] border-yellow-400 bg-zinc-950 text-xs font-semibold text-white shadow">${label}</div>`,
          }),
          keyboard: false,
        })
          .on("click", () => p.flyTo([lat, lng], Math.min(indeks.getClusterExpansionZoom(id), 18)))
          .addTo(lap);
      } else {
        const dipilih = pilih?.pilihan.has(prop.id) || pilih?.terkunci?.has(prop.id);
        L.circleMarker([lat, lng], {
          radius: dipilih ? 9 : 7,
          color: dipilih ? WARNA.hitam : WARNA.kuning,
          weight: dipilih ? 3 : 2,
          fillColor: dipilih ? WARNA.kuning : prop.ada_foto ? WARNA.hitam : WARNA.abu,
          fillOpacity: 1,
        })
          .on("click", () => setTerpilih({ id: prop.id, nama: prop.nama, kode: prop.kode, ada_foto: prop.ada_foto, lat, lng }))
          .addTo(lap);
      }
    }
  }, [indeks, pilih]);

  // Buat peta sekali.
  useEffect(() => {
    if (!elemen.current) return;
    const p = buatPeta(elemen.current, PUSAT_BAWAAN, 12);
    peta.current = p;
    lapisan.current = L.layerGroup().addTo(p);
    return () => {
      p.remove();
      peta.current = null;
      lapisan.current = null;
      posisi.current = null;
    };
  }, []);

  // Data/filter berubah: arahkan ke semua titik.
  useEffect(() => {
    const p = peta.current;
    if (!p) return;
    setTerpilih(null);
    if (titik.length > 0) {
      const batas = L.latLngBounds(titik.map(([, lat, lng]) => [lat, lng] as [number, number]));
      p.fitBounds(batas, { padding: [24, 24], maxZoom: 16, animate: false });
    }
  }, [titik]);

  // Gambar ulang klaster saat data/pilihan berubah dan tiap geser/zoom.
  useEffect(() => {
    const p = peta.current;
    if (!p) return;
    gambar();
    p.on("moveend", gambar);
    return () => {
      p.off("moveend", gambar);
    };
  }, [gambar]);

  async function lokasiSaya() {
    setMencari(true);
    try {
      const { lat, lng } = await ambilLokasiHp();
      const p = peta.current;
      if (!p) return;
      if (posisi.current) posisi.current.setLatLng([lat, lng]);
      else posisi.current = penandaPosisi([lat, lng]).addTo(p);
      p.flyTo([lat, lng], Math.max(p.getZoom(), 16));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setMencari(false);
    }
  }

  return (
    <div className="relative isolate h-[70dvh] min-h-96 overflow-hidden rounded-lg border">
      <div ref={elemen} className="size-full" aria-label="Peta outlet" />

      <Button
        type="button"
        variant="secondary"
        onClick={lokasiSaya}
        disabled={mencari}
        className="absolute top-3 right-3 z-[1000] h-11 shadow-md"
      >
        {mencari ? <Loader2 className="animate-spin" /> : <Crosshair />} Lokasi saya
      </Button>

      {titik.length === 0 && (
        <div className="absolute inset-x-3 top-16 z-[1000] rounded-lg border bg-background/95 p-3 text-sm text-muted-foreground shadow">
          Tidak ada outlet bertitik GPS yang cocok dengan filter.
        </div>
      )}

      {terpilih && (
        <div className="absolute inset-x-3 bottom-3 z-[1000] rounded-lg border bg-background p-3 shadow-lg md:right-auto md:w-96">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-medium">{terpilih.nama}</p>
              <p className="text-xs text-muted-foreground">
                {terpilih.kode ?? "Tanpa kode"} ·{" "}
                <span className="inline-flex items-center gap-1">
                  <Camera className="size-3" /> {terpilih.ada_foto ? "Ada foto" : "Belum ada foto"}
                </span>
              </p>
            </div>
            <Button variant="ghost" size="icon" className="size-11 shrink-0" onClick={() => setTerpilih(null)} aria-label="Tutup">
              <X />
            </Button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {pilih ? (
              pilih.terkunci?.has(terpilih.id) ? (
                <Button className="h-11" disabled>
                  Sudah di daftar
                </Button>
              ) : (
                <Button
                  className="h-11"
                  variant={pilih.pilihan.has(terpilih.id) ? "outline" : "default"}
                  onClick={() => {
                    pilih.onPilih(terpilih, !pilih.pilihan.has(terpilih.id));
                    setTerpilih(null);
                  }}
                >
                  {pilih.pilihan.has(terpilih.id) ? "Batalkan" : "Pilih"}
                </Button>
              )
            ) : (
              <Button asChild className="h-11">
                <Link href={`/admin/outlet/${terpilih.id}`}>Buka detail</Link>
              </Button>
            )}
            <Button asChild variant="outline" className="h-11">
              <a href={urlArahGoogleMaps(terpilih.lat, terpilih.lng)} target="_blank" rel="noreferrer">
                <Navigation /> Arah
              </a>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
