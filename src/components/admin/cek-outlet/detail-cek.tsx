"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ClipboardCheck, Loader2, MapPinOff, Navigation, Plus, Route, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { hapusItemCek, simpanUrutanCek } from "@/app/admin/cek-outlet/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { MAKS_TUJUAN_NAVIGASI, urlArah, urlNavigasiSemua } from "@/lib/cek-outlet/navigasi";
import { haversineM, susunRute, totalJarak } from "@/lib/cek-outlet/rute";
import { formatJarak, type DetailCek, type ItemCek } from "@/lib/validasi/cek-outlet";
import { cn } from "cn";
import { AksiDaftarCek } from "./aksi-daftar-cek";
import { BadgeStatusCek, BadgeStatusItem } from "./badge-status-cek";
import { formatTanggalRencana, RincianStatus } from "./kartu-daftar-cek";
import { LembarCek } from "./lembar-cek";
import { PetaCekDinamis } from "./peta-cek-dinamis";
import { usePosisi } from "./use-posisi";

type IdTab = "peta" | "daftar";

const tandaUrutan = (item: ItemCek[]) => item.map((i) => `${i.id}:${i.status}`).join(",");

export function DetailCekOutlet({ data, tabAwal, r2Siap }: { data: DetailCek; tabAwal: IdTab; r2Siap: boolean }) {
  const router = useRouter();
  const { cek } = data;
  const terkunci = cek.status === "selesai";
  const [tab, setTab] = useState<IdTab>(tabAwal);
  const { posisi, galat: galatPosisi, ambilSegar } = usePosisi();

  // Draf urutan (id item). Disinkronkan ulang bila data server berubah.
  const [tanda, setTanda] = useState(() => tandaUrutan(data.item));
  const [urutan, setUrutan] = useState<string[]>(() => data.item.map((i) => i.id));
  const [estimasi, setEstimasi] = useState<{ sebelum: number; sesudah: number } | null>(null);
  if (tanda !== tandaUrutan(data.item)) {
    setTanda(tandaUrutan(data.item));
    setUrutan(data.item.map((i) => i.id));
    setEstimasi(null);
  }

  const peta = useMemo(() => new Map(data.item.map((i) => [i.id, i])), [data.item]);
  const item = useMemo(() => urutan.map((id) => peta.get(id)).filter((i): i is ItemCek => !!i), [urutan, peta]);
  const berubah = urutan.join(",") !== data.item.map((i) => i.id).join(",");

  const [lembarId, setLembarId] = useState<string | null>(null);
  const [petaPilih, setPetaPilih] = useState<string | null>(null);
  const [sedang, mulai] = useTransition();

  const total = data.item.length;
  const belum = data.item.filter((i) => i.status === "belum");
  const dikunjungi = total - belum.length;
  const hitung = (s: ItemCek["status"]) => data.item.filter((i) => i.status === s).length;
  const persen = total > 0 ? Math.floor((dikunjungi / total) * 100) : 0;

  const belumBerurut = item.filter((i) => i.status === "belum");
  const urlSemua = urlNavigasiSemua(belumBerurut.map((i) => i.outlet));

  function gantiTab(t: IdTab) {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    window.history.replaceState(null, "", url);
  }

  function susun() {
    if (!posisi) {
      toast.error(galatPosisi ? `${galatPosisi}. Rute disusun dari posisi HP.` : "Menunggu lokasi HP…");
      return;
    }
    const sudah = item.filter((i) => i.status !== "belum");
    const titik = belumBerurut.map((i) => i.outlet);
    if (titik.length < 2) {
      toast.info("Rute hanya disusun untuk outlet yang belum dicek (minimal 2).");
      return;
    }
    const sebelum = totalJarak(posisi, titik, titik.map((_, i) => i));
    const { urutan: hasil, jarakM } = susunRute(posisi, titik);
    setUrutan([...sudah.map((i) => i.id), ...hasil.map((k) => belumBerurut[k].id)]);
    setEstimasi({ sebelum, sesudah: jarakM });
  }

  function geser(id: string, arah: -1 | 1) {
    setUrutan((u) => {
      const i = u.indexOf(id);
      const j = i + arah;
      if (i < 0 || j < 0 || j >= u.length) return u;
      const baru = [...u];
      [baru[i], baru[j]] = [baru[j], baru[i]];
      return baru;
    });
    setEstimasi(null);
  }

  function simpanUrutan() {
    mulai(async () => {
      const h = await simpanUrutanCek(cek.id, urutan);
      if (!h.ok) toast.error(h.pesan);
      else {
        toast.success(h.pesan);
        router.refresh();
      }
    });
  }

  function hapus(i: ItemCek) {
    if (!window.confirm(`Hapus ${i.outlet.nama_outlet} dari daftar cek?`)) return;
    mulai(async () => {
      const h = await hapusItemCek(cek.id, i.id);
      if (!h.ok) toast.error(h.pesan);
      else {
        toast.success(h.pesan);
        router.refresh();
      }
    });
  }

  const itemLembar = lembarId ? (peta.get(lembarId) ?? null) : null;
  const itemPeta = petaPilih ? (peta.get(petaPilih) ?? null) : null;
  const nomor = (id: string) => urutan.indexOf(id) + 1;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{cek.nama}</h1>
            <BadgeStatusCek status={cek.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {formatTanggalRencana(cek.tanggal_rencana)}
            {cek.dibuat_oleh_nama ? ` · dibuat ${cek.dibuat_oleh_nama}` : ""}
          </p>
        </div>
        <AksiDaftarCek cek={cek} belum={belum.length} bolehHapus={dikunjungi === 0} />
      </div>

      <div className="space-y-1.5 rounded-lg border p-3">
        <div className="flex items-baseline justify-between text-sm">
          <span>
            <span className="text-lg font-semibold tabular-nums">{dikunjungi}</span> dari <span className="tabular-nums">{total}</span>{" "}
            sudah dikunjungi
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">{persen}%</span>
        </div>
        <Progress value={persen} aria-label="Progres kunjungan" />
        <RincianStatus sudah={hitung("sudah_dicek")} tutup={hitung("tutup")} hilang={hitung("tidak_ditemukan")} />
      </div>

      {terkunci && (
        <Alert>
          <AlertDescription>Daftar cek sudah selesai. Buka kembali untuk mencatat, mengoreksi, atau mengubah urutan.</AlertDescription>
        </Alert>
      )}

      {/* Rute & navigasi */}
      {!terkunci && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="outline" className="h-11" onClick={susun} disabled={sedang || belumBerurut.length < 2}>
              <Route /> Susun rute dari posisi saya
            </Button>
            {urlSemua ? (
              <Button asChild className="h-11">
                <a href={urlSemua} target="_blank" rel="noreferrer">
                  <Navigation /> Navigasi {Math.min(MAKS_TUJUAN_NAVIGASI, belumBerurut.length)} berikutnya
                </a>
              </Button>
            ) : (
              <Button className="h-11" disabled>
                <Navigation /> Navigasi semua
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Navigasi membuka Google Maps untuk {MAKS_TUJUAN_NAVIGASI} outlet belum dicek berikutnya (batas Google Maps di HP).{" "}
            {!posisi && (galatPosisi ? `Lokasi: ${galatPosisi}.` : "Mencari lokasi HP…")}
          </p>
          {berubah && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent bg-accent/20 p-3 text-sm">
              <span>
                Urutan berubah, belum disimpan.
                {estimasi && (
                  <span className="block text-xs text-muted-foreground">
                    Perkiraan jarak lurus: {formatJarak(estimasi.sebelum)} → <strong>{formatJarak(estimasi.sesudah)}</strong>
                  </span>
                )}
              </span>
              <span className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11"
                  disabled={sedang}
                  onClick={() => {
                    setUrutan(data.item.map((i) => i.id));
                    setEstimasi(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="button" className="h-11" onClick={simpanUrutan} disabled={sedang}>
                  {sedang && <Loader2 className="animate-spin" />} Simpan urutan
                </Button>
              </span>
            </div>
          )}
        </div>
      )}

      <nav className="flex gap-1 border-b" aria-label="Tampilan daftar cek">
        {(["peta", "daftar"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => gantiTab(t)}
            aria-current={tab === t ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-4 text-sm font-medium capitalize transition-colors",
              tab === t ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t === "peta" ? "Peta" : "Daftar"}
          </button>
        ))}
      </nav>

      {tab === "peta" ? (
        <div className="relative">
          <PetaCekDinamis item={item} posisi={posisi} terpilihId={petaPilih} onPilih={setPetaPilih} />
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-zinc-400" /> Belum</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-success" /> Sudah dicek</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-warning" /> Tutup</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-destructive" /> Tidak ditemukan</span>
            <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-blue-600" /> Posisi saya</span>
          </p>
          {itemPeta && (
            <div className="absolute inset-x-3 top-16 z-[1000] rounded-lg border bg-background p-3 shadow-lg md:right-auto md:w-96">
              <KartuItem
                item={itemPeta}
                nomor={nomor(itemPeta.id)}
                jarak={posisi ? haversineM(posisi, itemPeta.outlet) : null}
                onCek={() => setLembarId(itemPeta.id)}
                onTutup={() => setPetaPilih(null)}
                terkunci={terkunci}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <ol className="space-y-2">
            {item.map((i, idx) => (
              <li key={i.id} className="rounded-lg border p-3">
                <KartuItem
                  item={i}
                  nomor={idx + 1}
                  jarak={posisi ? haversineM(posisi, i.outlet) : null}
                  onCek={() => setLembarId(i.id)}
                  terkunci={terkunci}
                />
                {!terkunci && (
                  <div className="mt-2 flex items-center gap-1 border-t pt-2">
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Naikkan urutan" disabled={idx === 0 || sedang} onClick={() => geser(i.id, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Turunkan urutan" disabled={idx === item.length - 1 || sedang} onClick={() => geser(i.id, 1)}>
                      <ArrowDown />
                    </Button>
                    {i.status === "belum" && (
                      <Button type="button" variant="ghost" className="ml-auto h-11 text-destructive" disabled={sedang || berubah || total <= 1} onClick={() => hapus(i)}>
                        <Trash2 /> Hapus
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {!terkunci && total < 100 && (
            <Button asChild variant="outline" className="h-11 w-full">
              <Link href={`/admin/cek-outlet/${cek.id}/tambah`}>
                <Plus /> Tambah outlet
              </Link>
            </Button>
          )}
        </div>
      )}

      <LembarCek
        item={itemLembar}
        nomor={itemLembar ? nomor(itemLembar.id) : 0}
        terkunci={terkunci}
        r2Siap={r2Siap}
        posisi={posisi}
        galatPosisi={galatPosisi}
        ambilSegar={ambilSegar}
        onTutup={() => setLembarId(null)}
      />
    </div>
  );
}

function KartuItem({
  item,
  nomor,
  jarak,
  onCek,
  onTutup,
  terkunci,
}: {
  item: ItemCek;
  nomor: number;
  jarak: number | null;
  onCek: () => void;
  onTutup?: () => void;
  terkunci: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">
          {nomor}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{item.outlet.nama_outlet}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[item.outlet.kode_outlet, item.outlet.sektor].filter(Boolean).join(" · ") || "Tanpa kode"}
            {jarak !== null && ` · ±${formatJarak(jarak)}`}
          </p>
          {item.status !== "belum" && (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              {item.jarak_m === null && <MapPinOff className="size-3" />}
              {item.jarak_m !== null ? `Dicek ${formatJarak(item.jarak_m)} dari titik` : (item.keterangan_gps ?? "Tanpa GPS")}
              {item.catatan_temuan ? ` · ${item.catatan_temuan}` : ""}
            </p>
          )}
        </div>
        <BadgeStatusItem status={item.status} className="shrink-0" />
      </div>
      <div className={cn("grid gap-2", onTutup ? "grid-cols-3" : "grid-cols-2")}>
        <Button asChild variant="outline" className="h-11">
          <a href={urlArah(item.outlet)} target="_blank" rel="noreferrer">
            <Navigation /> Arah
          </a>
        </Button>
        <Button type="button" className="h-11" variant={item.status === "belum" ? "default" : "outline"} onClick={onCek}>
          <ClipboardCheck /> {terkunci ? "Lihat" : item.status === "belum" ? "Cek" : "Koreksi"}
        </Button>
        {onTutup && (
          <Button type="button" variant="ghost" className="h-11" onClick={onTutup}>
            Tutup
          </Button>
        )}
      </div>
    </div>
  );
}
