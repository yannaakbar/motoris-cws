import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX2 } from "lucide-react";
import { FormGenerateBon } from "@/components/admin/bon-stok/form-generate";
import { PemilihTanggal } from "@/components/admin/bon-stok/pemilih-tanggal";
import { RingkasanBon } from "@/components/admin/bon-stok/ringkasan-bon";
import { TabelBonKaryawan } from "@/components/admin/bon-stok/tabel-bon-karyawan";
import { TabelFlatTotal } from "@/components/admin/bon-stok/tabel-flat-total";
import { TabelPenambahan } from "@/components/admin/bon-stok/tabel-penambahan";
import { TabelRincian } from "@/components/admin/bon-stok/tabel-rincian";
import { TabelSettingJatah } from "@/components/admin/bon-stok/tabel-setting-jatah";
import { TabelSisaPembawaan } from "@/components/admin/bon-stok/tabel-sisa-pembawaan";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatRincianBon } from "@/lib/bon-stok/rincian";
import { formatTanggal, hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import {
  KOLOM_PRODUK_BON,
  KOLOM_STOK,
  hariLibur,
  tanggalValid,
  urutkanProduk,
  type BarisBonAwal,
  type BarisBonHarian,
  type BarisPenambahan,
  type BarisProdukBon,
  type BarisStok,
} from "@/lib/validasi/bon-stok";

export const metadata: Metadata = { title: "Bon Stok" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TAB = [
  { id: "setting", label: "Setting jatah" },
  { id: "bon-awal", label: "Bon awal" },
  { id: "penambahan", label: "Penambahan" },
  { id: "karyawan", label: "Per karyawan" },
  { id: "flat", label: "Flat total" },
  { id: "sisa", label: "Sisa pembawaan" },
  { id: "rincian", label: "Rincian" },
] as const;
type IdTab = (typeof TAB)[number]["id"];

type ProfilMotoris = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };
type BarisPenambahanDb = Omit<BarisPenambahan, "oleh"> & { pembuat: { nama: string } | null };

type Param = { tanggal?: string | string[]; tab?: string | string[]; karyawan?: string | string[] };

/** Sidik jari data → kunci komponen agar isian di-reset dari server setelah simpan. */
function sidik(teks: string): string {
  let h = 5381;
  for (let i = 0; i < teks.length; i++) h = ((h << 5) + h + teks.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export default async function HalamanBonStok({ searchParams }: { searchParams: Promise<Param> }) {
  await wajibPeran("admin");
  const param = await searchParams;
  const tanggal = typeof param.tanggal === "string" && tanggalValid(param.tanggal) ? param.tanggal : hariIniJakarta();
  const tab: IdTab = TAB.some((t) => t.id === param.tab) ? (param.tab as IdTab) : "bon-awal";
  const karyawanDipilih = typeof param.karyawan === "string" && UUID.test(param.karyawan) ? param.karyawan : null;

  const supabase = await createClient();
  const [produk, motoris, stok, penambahan, bonHarian, bonAwal] = await Promise.all([
    supabase.from("produk").select(`${KOLOM_PRODUK_BON}, is_active`).returns<(BarisProdukBon & { is_active: boolean })[]>(),
    supabase
      .from("profiles")
      .select("id, id_karyawan, nama, status")
      .eq("role", "motoris")
      .order("nama")
      .returns<ProfilMotoris[]>(),
    supabase.from("v_stok_harian").select(KOLOM_STOK).eq("tanggal", tanggal).returns<BarisStok[]>(),
    supabase
      .from("stok_mutasi")
      .select("id, karyawan_id, produk_id, qty, dibuat_pada, pembuat:profiles!stok_mutasi_dibuat_oleh_fkey(nama)")
      .eq("tanggal", tanggal)
      .eq("jenis", "penambahan")
      .order("dibuat_pada")
      .returns<BarisPenambahanDb[]>(),
    supabase.from("bon_stok_harian").select("produk_id, qty_per_motoris, sisa_pembawaan, flat_total").eq("tanggal", tanggal).returns<BarisBonHarian[]>(),
    supabase
      .from("stok_mutasi")
      .select("karyawan_id, produk_id")
      .eq("tanggal", tanggal)
      .eq("jenis", "bon_awal")
      .returns<BarisBonAwal[]>(),
  ]);

  const judul = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Bon Stok</h1>
      <p className="text-sm text-muted-foreground">
        Bon harian rokok &amp; Gonusa per motoris. Sisa = bon awal + penambahan − terjual − N+; sisa kemarin tidak terbawa.
      </p>
    </div>
  );

  if (produk.error || motoris.error || stok.error || penambahan.error || bonHarian.error || bonAwal.error) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data bon stok gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const semuaProduk = urutkanProduk(produk.data);
  const produkAktif = semuaProduk.filter((p) => p.is_active);
  const motorisAktif = motoris.data.filter((m) => m.status === "aktif");
  // "Punya bon awal" = ada baris bon_awal (hasil generate); penambahan di luar bon awal tidak dihitung.
  const punyaBon = new Set(bonAwal.data.map((b) => b.karyawan_id));
  const punyaStok = new Set(stok.data.map((s) => s.karyawan_id));
  // Daftar per karyawan: motoris aktif + motoris nonaktif yang punya stok tanggal ini.
  const motorisTabel = motoris.data.filter((m) => m.status === "aktif" || punyaStok.has(m.id));
  const dataPenambahan: BarisPenambahan[] = penambahan.data.map(({ pembuat, ...p }) => ({ ...p, oleh: pembuat?.nama ?? null }));
  const libur = hariLibur(tanggal);
  const rincian = tab === "rincian" ? await muatRincianBon(supabase, tanggal, semuaProduk) : null;

  const versi = sidik(
    [
      ...stok.data.map((s) => `${s.karyawan_id}${s.produk_id}${s.bon_awal}:${s.penambahan}:${s.sisa}`),
      ...bonAwal.data.map((b) => `${b.karyawan_id}${b.produk_id}`),
      ...dataPenambahan.map((p) => p.id),
      ...bonHarian.data.map((b) => `${b.produk_id}${b.qty_per_motoris}:${b.sisa_pembawaan}:${b.flat_total}`),
    ].join("|"),
  );

  function urlTab(id: IdTab) {
    const q = new URLSearchParams({ tanggal, tab: id });
    if (karyawanDipilih) q.set("karyawan", karyawanDipilih);
    return `/admin/bon-stok?${q}`;
  }

  return (
    <div className="space-y-4">
      {judul}

      <div className="flex flex-wrap items-end gap-3">
        <PemilihTanggal tanggal={tanggal} />
        <p className="pb-2 text-sm text-muted-foreground">{formatTanggal(tanggal)}</p>
      </div>

      {libur && (
        <Alert variant="destructive">
          <CalendarX2 />
          <AlertTitle>Sabtu/Minggu bukan hari kerja</AlertTitle>
          <AlertDescription>Bon tidak bisa dibuat atau diubah pada tanggal ini. Pilih tanggal Senin–Jumat.</AlertDescription>
        </Alert>
      )}

      <RingkasanBon motorisAktif={motorisAktif} punyaBon={[...punyaBon]} />

      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Bagian bon stok">
        {TAB.map((t) => (
          <Link
            key={t.id}
            href={urlTab(t.id)}
            scroll={false}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-10 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
              tab === t.id ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "setting" && <TabelSettingJatah produk={produkAktif} />}
      {tab === "bon-awal" && (
        <FormGenerateBon
          key={`${tanggal}:${versi}`}
          tanggal={tanggal}
          hariIni={hariIniJakarta()}
          libur={libur}
          produk={produkAktif}
          motoris={motorisAktif}
          bonAwal={bonAwal.data}
          bonHarian={bonHarian.data}
        />
      )}
      {tab === "penambahan" && (
        <TabelPenambahan
          key={tanggal}
          tanggal={tanggal}
          libur={libur}
          motoris={motorisTabel}
          produk={semuaProduk}
          stok={stok.data}
          bonAwal={bonAwal.data}
          bonHarian={bonHarian.data}
        />
      )}
      {tab === "karyawan" && (
        <TabelBonKaryawan
          key={`${tanggal}:${karyawanDipilih}:${versi}`}
          tanggal={tanggal}
          libur={libur}
          karyawanDipilih={karyawanDipilih}
          motoris={motorisTabel}
          produk={semuaProduk}
          stok={stok.data}
          bonAwal={bonAwal.data}
          penambahan={dataPenambahan}
        />
      )}
      {tab === "flat" && (
        <TabelFlatTotal key={tanggal} tanggal={tanggal} libur={libur} produk={semuaProduk} stok={stok.data} bonHarian={bonHarian.data} />
      )}
      {tab === "sisa" && (
        <TabelSisaPembawaan
          key={`${tanggal}:${versi}`}
          tanggal={tanggal}
          libur={libur}
          produk={semuaProduk}
          stok={stok.data}
          bonAwal={bonAwal.data}
          bonHarian={bonHarian.data}
        />
      )}
      {tab === "rincian" &&
        (rincian ? (
          <TabelRincian data={rincian} tanggal={tanggal} />
        ) : (
          <Alert variant="destructive">
            <AlertDescription>Rincian bon gagal dimuat. Muat ulang halaman.</AlertDescription>
          </Alert>
        ))}
    </div>
  );
}
