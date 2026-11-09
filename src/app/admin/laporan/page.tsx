import type { Metadata } from "next";
import Link from "next/link";
import { TabInsentifGaji } from "@/components/admin/laporan/tab-insentif-gaji";
import { TabRealisasi } from "@/components/admin/laporan/tab-realisasi";
import { TabRekapHarian } from "@/components/admin/laporan/tab-rekap-harian";
import { TabSetoran } from "@/components/admin/laporan/tab-setoran";
import { TabStok } from "@/components/admin/laporan/tab-stok";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { muatCetakStok } from "@/lib/laporan/cetak-stok";
import { muatInsentifGaji, muatLaporanRealisasi } from "@/lib/laporan/data";
import { galatDb } from "@/lib/rekap/galat";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import {
  JENIS_SETORAN,
  skemaBulanTahun,
  skemaTanggal,
  type DataSetoran,
  type InfoSetoran,
  type JenisSetoran,
} from "@/lib/validasi/laporan";

export const metadata: Metadata = { title: "Laporan" };

const TAB = [
  { id: "setoran", label: "Setoran harian" },
  { id: "stok", label: "Cetak stok" },
  { id: "realisasi", label: "Realisasi KPI" },
  { id: "rekap", label: "Rekap harian" },
  { id: "insentif", label: "Insentif & gaji" },
] as const;
type IdTab = (typeof TAB)[number]["id"];

type Param = { tab?: string; tanggal?: string; jenis?: string; periode?: string; bulan?: string; tahun?: string };

function GagalMuat({ pesan = "Data laporan gagal dimuat. Muat ulang halaman." }: { pesan?: string }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{pesan}</AlertDescription>
    </Alert>
  );
}

function PilihTanggal({ tab, tanggal, maks, jenis }: { tab: IdTab; tanggal: string; maks: string; jenis?: JenisSetoran }) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value={tab} />
      {jenis && <input type="hidden" name="jenis" value={jenis} />}
      <div className="space-y-1.5">
        <label htmlFor={`tgl-${tab}`} className="text-sm font-medium">
          Tanggal
        </label>
        <Input id={`tgl-${tab}`} type="date" name="tanggal" defaultValue={tanggal} max={maks} className="w-44" />
      </div>
      <Button type="submit" variant="outline" size="sm">
        Tampilkan
      </Button>
    </form>
  );
}

async function IsiTab({ tab, param }: { tab: IdTab; param: Param }) {
  const supabase = await createClient();
  const hariIni = hariIniJakarta();
  const tanggal = skemaTanggal.safeParse(param.tanggal).success ? param.tanggal! : hariIni;

  if (tab === "setoran") {
    const jenis: JenisSetoran = JENIS_SETORAN.find((j) => j === param.jenis) ?? "rokok";
    const [info, awal] = await Promise.all([
      supabase.rpc("info_setoran", { p_tanggal: tanggal }),
      supabase.rpc("pratinjau_setoran", { p_tanggal: tanggal, p_jenis: jenis, p_uang_logam: 0, p_pecahan: {} }),
    ]);
    if (info.error) return <GagalMuat />;
    return (
      <div className="space-y-4">
        <PilihTanggal tab={tab} tanggal={tanggal} maks={hariIni} jenis={jenis} />
        <TabSetoran
          key={`${tanggal}-${jenis}`}
          tanggal={tanggal}
          jenis={jenis}
          info={info.data as InfoSetoran}
          awal={awal.error ? null : (awal.data as DataSetoran)}
          galatAwal={awal.error ? galatDb("laporan", "pratinjau setoran", awal.error).pesan : null}
        />
      </div>
    );
  }

  if (tab === "stok") {
    const { hasil } = await muatCetakStok(supabase, tanggal);
    return (
      <div className="space-y-4">
        <PilihTanggal tab={tab} tanggal={tanggal} maks={hariIni} />
        {hasil ? <TabStok data={hasil.data} kelompok={hasil.kelompok} /> : <GagalMuat />}
      </div>
    );
  }

  if (tab === "realisasi") {
    const lap = await muatLaporanRealisasi(supabase, param.periode ?? null);
    if (!lap) return <GagalMuat />;
    if (!lap.periode) {
      return (
        <Alert>
          <AlertTitle>Belum ada periode KPI</AlertTitle>
          <AlertDescription>Buat periode di menu Periode KPI.</AlertDescription>
        </Alert>
      );
    }
    return <TabRealisasi lap={lap} />;
  }

  if (tab === "rekap") return <TabRekapHarian hariIni={hariIni} />;

  const [th, bl] = hariIni.split("-").map(Number);
  const cek = skemaBulanTahun.safeParse({ bulan: param.bulan ?? bl, tahun: param.tahun ?? th });
  const { bulan, tahun } = cek.success ? cek.data : { bulan: bl, tahun: th };
  const lap = await muatInsentifGaji(supabase, bulan, tahun);
  if (!lap) return <GagalMuat />;
  return <TabInsentifGaji lap={lap} />;
}

export default async function HalamanLaporan({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await wajibPeran("admin");
  const mentah = await searchParams;
  const param: Param = Object.fromEntries(Object.entries(mentah).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab: IdTab = TAB.some((t) => t.id === param.tab) ? (param.tab as IdTab) : "setoran";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Laporan</h1>
        <p className="text-sm text-muted-foreground">Cetak setoran & stok, laporan realisasi KPI, export rekap harian, rekap insentif & penggajian.</p>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Jenis laporan">
        {TAB.map((t) => (
          <Link
            key={t.id}
            href={`/admin/laporan?tab=${t.id}`}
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

      <IsiTab tab={tab} param={param} />
    </div>
  );
}
