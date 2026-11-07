"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, MapPinOff, Search, X } from "lucide-react";
import { cariOutletUntukCek, titikOutletUntukCek, type FilterPemilih } from "@/app/admin/cek-outlet/actions";
import { PetaOutletDinamis } from "@/components/admin/outlet/peta-dinamis";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { HalamanOutlet, InfoOutlet, TitikOutlet } from "@/lib/validasi/outlet";
import { cn } from "cn";

export type OutletTerpilih = { id: string; nama: string; kode: string | null };

const SEMUA = "__semua";
const TAB = [
  { id: "cari", label: "Cari" },
  { id: "peta", label: "Peta" },
  { id: "terpilih", label: "Terpilih" },
] as const;
type IdTab = (typeof TAB)[number]["id"];

/**
 * Pilih outlet aktif bertitik GPS untuk daftar cek: cari nama/kode + filter zona/sektor, atau langsung di peta.
 * Pilihan disimpan di state (Map menjaga urutan pilih = urutan awal daftar).
 */
export function PemilihOutlet({
  info,
  terpilih,
  onUbah,
  terkunci,
  batas,
}: {
  info: InfoOutlet;
  terpilih: Map<string, OutletTerpilih>;
  onUbah: React.Dispatch<React.SetStateAction<Map<string, OutletTerpilih>>>;
  /** outlet yang sudah ada di daftar (mode tambah) */
  terkunci?: ReadonlySet<string>;
  /** maksimal outlet yang boleh dipilih */
  batas: number;
}) {
  const [tab, setTab] = useState<IdTab>("cari");
  const [cariKetik, setCariKetik] = useState("");
  const [filter, setFilter] = useState<FilterPemilih>({ cari: "", zona: "", sektor: "" });
  const [hal, setHal] = useState(1);
  const [hasil, setHasil] = useState<HalamanOutlet | null>(null);
  const [titik, setTitik] = useState<TitikOutlet[] | null>(null);
  // Permintaan terakhir yang selesai (memuat = kunci sekarang belum selesai).
  const [selesaiKunci, setSelesaiKunci] = useState<string | null>(null);
  const [galatMuat, setGalatMuat] = useState<{ kunci: string; pesan: string } | null>(null);
  const kunci = `${tab}|${filter.cari}|${filter.zona}|${filter.sektor}|${tab === "cari" ? hal : ""}`;
  const memuat = tab !== "terpilih" && selesaiKunci !== kunci;
  const galat = galatMuat?.kunci === kunci ? galatMuat.pesan : null;

  const penuh = terpilih.size >= batas;

  const pilihanSektor = useMemo(() => {
    const daftar = info.sektor.filter((s) => !filter.zona || s.zona === filter.zona).map((s) => s.sektor);
    return [...new Set(daftar)].sort((a, b) => a.localeCompare(b, "id"));
  }, [info.sektor, filter.zona]);

  // Pencarian ditunda 400 ms.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilter((f) => (f.cari === cariKetik.trim() ? f : { ...f, cari: cariKetik.trim() }));
      setHal(1);
    }, 400);
    return () => clearTimeout(t);
  }, [cariKetik]);

  // Muat daftar (tab Cari) atau titik (tab Peta) sesuai filter.
  useEffect(() => {
    if (tab === "terpilih") return;
    let batal = false;
    const k = kunci;
    const tugas =
      tab === "cari"
        ? cariOutletUntukCek(filter, hal).then((h) => {
            if (batal) return;
            if (h.ok) setHasil(h.data);
            else setGalatMuat({ kunci: k, pesan: h.pesan });
          })
        : titikOutletUntukCek(filter).then((h) => {
            if (batal) return;
            if (h.ok) setTitik(h.data);
            else setGalatMuat({ kunci: k, pesan: h.pesan });
          });
    tugas
      .catch(() => !batal && setGalatMuat({ kunci: k, pesan: "Data outlet gagal dimuat. Periksa koneksi." }))
      .finally(() => !batal && setSelesaiKunci(k));
    return () => {
      batal = true;
    };
    // kunci sudah mewakili tab, filter, dan hal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunci]);

  function ubahPilihan(o: OutletTerpilih, pilih: boolean) {
    onUbah((lama) => {
      if (pilih && (lama.size >= batas || terkunci?.has(o.id) || lama.has(o.id))) return lama;
      if (!pilih && !lama.has(o.id)) return lama;
      const baru = new Map(lama);
      if (pilih) baru.set(o.id, o);
      else baru.delete(o.id);
      return baru;
    });
  }

  const modePilih = useMemo(
    () => ({
      pilihan: new Set(terpilih.keys()) as ReadonlySet<string>,
      terkunci,
      onPilih: (t: OutletTerpilih, pilih: boolean) => ubahPilihan(t, pilih),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [terpilih, terkunci],
  );

  const bisaDipilih = (hasil?.baris ?? []).filter((b) => b.lat !== null && !terkunci?.has(b.id));
  const semuaHalamanTerpilih = bisaDipilih.length > 0 && bisaDipilih.every((b) => terpilih.has(b.id));
  const jumlahHal = hasil ? Math.max(1, Math.ceil(hasil.total / 50)) : 1;

  return (
    <div className="space-y-3">
      <nav className="flex gap-1 border-b" aria-label="Cara memilih outlet">
        {TAB.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-4 text-sm font-medium transition-colors",
              tab === t.id ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.id === "terpilih" && <span className="ml-1.5 rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{terpilih.size}</span>}
          </button>
        ))}
      </nav>

      {tab !== "terpilih" && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={cariKetik}
              onChange={(e) => setCariKetik(e.target.value)}
              placeholder="Cari nama atau kode outlet"
              aria-label="Cari nama atau kode outlet"
              className="h-11 pl-9"
              maxLength={100}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Select
              value={filter.zona || SEMUA}
              onValueChange={(v) => {
                setFilter((f) => ({ ...f, zona: v === SEMUA ? "" : v, sektor: "" }));
                setHal(1);
              }}
            >
              <SelectTrigger className="h-11 w-full" aria-label="Filter zona">
                <SelectValue placeholder="Zona" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEMUA}>Semua zona</SelectItem>
                {info.zona.map((z) => (
                  <SelectItem key={z} value={z}>
                    {z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={filter.sektor || SEMUA}
              onValueChange={(v) => {
                setFilter((f) => ({ ...f, sektor: v === SEMUA ? "" : v }));
                setHal(1);
              }}
            >
              <SelectTrigger className="h-11 w-full" aria-label="Filter sektor">
                <SelectValue placeholder="Sektor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEMUA}>Semua sektor</SelectItem>
                {pilihanSektor.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {penuh && (
        <Alert>
          <AlertDescription>Batas {batas} outlet per daftar cek tercapai.</AlertDescription>
        </Alert>
      )}
      {galat && (
        <Alert variant="destructive">
          <AlertDescription>{galat}</AlertDescription>
        </Alert>
      )}

      {tab === "cari" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>{hasil ? `${hasil.total.toLocaleString("id-ID")} outlet aktif` : "Memuat…"}</span>
            <div className="flex items-center gap-2">
              {memuat && <Loader2 className="size-4 animate-spin" aria-label="Memuat" />}
              {bisaDipilih.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={!semuaHalamanTerpilih && penuh}
                  onClick={() =>
                    onUbah((lama) => {
                      const baru = new Map(lama);
                      if (semuaHalamanTerpilih) bisaDipilih.forEach((b) => baru.delete(b.id));
                      else
                        for (const b of bisaDipilih) {
                          if (baru.size >= batas) break;
                          baru.set(b.id, { id: b.id, nama: b.nama_outlet, kode: b.kode_outlet });
                        }
                      return baru;
                    })
                  }
                >
                  {semuaHalamanTerpilih ? "Batal pilih halaman" : "Pilih semua di halaman"}
                </Button>
              )}
            </div>
          </div>
          <ul className="divide-y rounded-lg border">
            {(hasil?.baris ?? []).map((b) => {
              const tanpaTitik = b.lat === null;
              const sudahAda = terkunci?.has(b.id) ?? false;
              const dipilih = terpilih.has(b.id);
              const nonaktif = tanpaTitik || sudahAda || (!dipilih && penuh);
              return (
                <li key={b.id}>
                  <button
                    type="button"
                    disabled={nonaktif}
                    onClick={() => ubahPilihan({ id: b.id, nama: b.nama_outlet, kode: b.kode_outlet }, !dipilih)}
                    aria-pressed={dipilih}
                    className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-md border-2",
                        dipilih || sudahAda ? "border-primary bg-primary text-primary-foreground" : "border-input",
                      )}
                      aria-hidden
                    >
                      {(dipilih || sudahAda) && <Check className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{b.nama_outlet}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[b.kode_outlet, b.zona, b.sektor].filter(Boolean).join(" · ") || "Tanpa kode"}
                      </span>
                    </span>
                    {tanpaTitik && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <MapPinOff className="size-3.5" /> Tanpa titik GPS
                      </span>
                    )}
                    {sudahAda && <span className="shrink-0 text-xs text-muted-foreground">Sudah di daftar</span>}
                  </button>
                </li>
              );
            })}
            {hasil && hasil.baris.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">Tidak ada outlet yang cocok.</li>}
          </ul>
          {jumlahHal > 1 && (
            <div className="flex items-center justify-between">
              <Button type="button" variant="outline" className="h-11" disabled={hal <= 1 || memuat} onClick={() => setHal((h) => h - 1)}>
                <ChevronLeft /> Sebelumnya
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                {hal} / {jumlahHal}
              </span>
              <Button type="button" variant="outline" className="h-11" disabled={hal >= jumlahHal || memuat} onClick={() => setHal((h) => h + 1)}>
                Berikutnya <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      )}

      {tab === "peta" && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {titik ? `${titik.length.toLocaleString("id-ID")} outlet aktif bertitik GPS.` : "Memuat titik…"} Ketuk titik lalu
            Pilih. Titik kuning = terpilih.
          </p>
          {titik && <PetaOutletDinamis titik={titik} pilih={modePilih} />}
        </div>
      )}

      {tab === "terpilih" &&
        (terpilih.size === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Belum ada outlet terpilih.</p>
        ) : (
          <ol className="divide-y rounded-lg border">
            {[...terpilih.values()].map((o, i) => (
              <li key={o.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                <span className="w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{o.nama}</span>
                  <span className="block text-xs text-muted-foreground">{o.kode ?? "Tanpa kode"}</span>
                </span>
                <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Hapus ${o.nama}`} onClick={() => ubahPilihan(o, false)}>
                  <X />
                </Button>
              </li>
            ))}
          </ol>
        ))}
    </div>
  );
}
