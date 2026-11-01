import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { KOLOM_INSENTIF, type BarisInsentif } from "@/lib/validasi/insentif";
import { KOLOM_PERIODE, type BarisPeriode } from "@/lib/validasi/periode";
import { KOLOM_REALISASI, KODE_REALISASI, type BarisRealisasi, type KodeRealisasi } from "@/lib/validasi/realisasi";
import { KOLOM_SLIP, type BarisSlip } from "@/lib/validasi/slip";
import { KOLOM_TARGET, type BarisTarget } from "@/lib/validasi/target";

type Klien = Awaited<ReturnType<typeof createClient>>;
type Motoris = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const LABEL_KPI: Record<KodeRealisasi, string> = {
  ec_p1: "EC P1",
  ec_p2: "EC P2",
  ec_gdp: "EC GDP",
  omset: "Omset",
  call: "Call",
  kopi: "Kopi",
  hk_aktual: "HK",
};
export { KODE_REALISASI };

export type BarisLaporanRealisasi = {
  motoris: Motoris;
  target: BarisTarget | null;
  realisasi: BarisRealisasi | null;
};

export type LaporanRealisasi = { periode: BarisPeriode; semuaPeriode: BarisPeriode[]; baris: BarisLaporanRealisasi[] };

/** Target satu KPI (HK aktual dibandingkan dengan target HK). */
export function nilaiTarget(t: BarisTarget | null, k: KodeRealisasi): number | null {
  if (!t) return null;
  return Number(k === "hk_aktual" ? t.hk : t[k]);
}

/** Di bawah target (penanda merah); target 0/kosong tidak dinilai. */
export function kurangDariTarget(b: BarisLaporanRealisasi, k: KodeRealisasi): boolean {
  const t = nilaiTarget(b.target, k);
  const v = b.realisasi ? b.realisasi[k] : null;
  return v != null && t != null && t > 0 && v < t;
}

/**
 * Laporan realisasi KPI satu periode: periode diminta → periode aktif → terbaru.
 * Baris = motoris aktif + motoris yang punya target/realisasi. null = galat database; periode null = belum ada periode.
 */
export async function muatLaporanRealisasi(
  supabase: Klien,
  periodeId: string | null,
): Promise<LaporanRealisasi | { periode: null; semuaPeriode: BarisPeriode[] } | null> {
  const [daftar, motoris] = await Promise.all([
    supabase.from("v_periode_kpi").select(KOLOM_PERIODE).order("tahun", { ascending: false }).order("bulan", { ascending: false }).returns<BarisPeriode[]>(),
    supabase.from("profiles").select("id, id_karyawan, nama, status").eq("role", "motoris").order("nama").returns<Motoris[]>(),
  ]);
  if (daftar.error || motoris.error) return null;

  const id = periodeId && UUID.test(periodeId) ? periodeId : null;
  const periode = daftar.data.find((p) => p.id === id) ?? daftar.data.find((p) => p.status === "aktif") ?? daftar.data[0] ?? null;
  if (!periode) return { periode: null, semuaPeriode: daftar.data };

  const [target, realisasi] = await Promise.all([
    supabase.from("target_kpi").select(KOLOM_TARGET).eq("periode_id", periode.id).is("dihapus_pada", null).returns<BarisTarget[]>(),
    supabase.from("realisasi_kpi").select(KOLOM_REALISASI).eq("periode_id", periode.id).returns<BarisRealisasi[]>(),
  ]);
  if (target.error || realisasi.error) return null;

  const petaTarget = new Map(target.data.map((t) => [t.karyawan_id, t]));
  const petaRealisasi = new Map(realisasi.data.map((r) => [r.karyawan_id, r]));
  const baris = motoris.data
    .filter((m) => m.status === "aktif" || petaTarget.has(m.id) || petaRealisasi.has(m.id))
    .map((m) => ({ motoris: m, target: petaTarget.get(m.id) ?? null, realisasi: petaRealisasi.get(m.id) ?? null }));
  return { periode, semuaPeriode: daftar.data, baris };
}

export type BarisLaporanInsentif = { motoris: Motoris; insentif: BarisInsentif | null };
export type LaporanInsentifGaji = {
  bulan: number;
  tahun: number;
  /** Periode KPI bulan X (null bila belum dibuat). Insentifnya dibayar di slip bulan X+1. */
  periode: BarisPeriode | null;
  insentif: BarisLaporanInsentif[];
  /** Slip gaji bulan X (memuat insentif periode KPI bulan X−1). */
  slip: BarisSlip[];
};

/** Rekap insentif & penggajian bulan X. null = galat database. */
export async function muatInsentifGaji(supabase: Klien, bulan: number, tahun: number): Promise<LaporanInsentifGaji | null> {
  const [periode, motoris, slip] = await Promise.all([
    supabase.from("v_periode_kpi").select(KOLOM_PERIODE).eq("bulan", bulan).eq("tahun", tahun).maybeSingle<BarisPeriode>(),
    supabase.from("profiles").select("id, id_karyawan, nama, status").eq("role", "motoris").order("nama").returns<Motoris[]>(),
    supabase.from("v_slip_gaji").select(KOLOM_SLIP).eq("bulan", bulan).eq("tahun", tahun).order("nama").returns<BarisSlip[]>(),
  ]);
  if (periode.error || motoris.error || slip.error) return null;

  let insentif: BarisInsentif[] = [];
  if (periode.data) {
    const hasil = await supabase.from("v_insentif").select(KOLOM_INSENTIF).eq("periode_id", periode.data.id).returns<BarisInsentif[]>();
    if (hasil.error) return null;
    insentif = hasil.data;
  }
  const peta = new Map(insentif.map((i) => [i.karyawan_id, i]));
  return {
    bulan,
    tahun,
    periode: periode.data,
    insentif: motoris.data
      .filter((m) => m.status === "aktif" || peta.has(m.id))
      .map((m) => ({ motoris: m, insentif: peta.get(m.id) ?? null })),
    slip: slip.data,
  };
}
