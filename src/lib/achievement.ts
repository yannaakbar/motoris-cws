import type { StatusKpi } from "@/lib/validasi/realisasi";
import type { KodeKpi } from "@/lib/validasi/target";

// Semua angka dihitung fungsi Postgres public.achievement_periode (0027); di sini hanya tipe & tampilan.

export type BadgeAchievement = "over" | "tercapai" | "hampir" | "jauh" | "waktu_habis" | "tanpa_target";
export type BadgeKeseluruhan = Exclude<BadgeAchievement, "over">;

/** Satu baris hasil achievement_periode: satu karyawan × satu KPI. */
export type BarisAchievement = {
  karyawan_id: string;
  id_karyawan: string | null;
  nama: string;
  status_karyawan: "aktif" | "nonaktif";
  kpi: KodeKpi;
  urutan: number;
  target: number;
  realisasi: number;
  persen: number | null;
  kekurangan: number;
  kebutuhan_per_hari: number | null;
  hk_target: number;
  hk_aktual: number;
  sisa_hk: number;
  badge: BadgeAchievement;
  badge_keseluruhan: BadgeKeseluruhan;
  ada_target: boolean;
  ada_rekap: boolean;
  is_override: boolean;
  status_kpi: StatusKpi | null;
  dihitung_pada: string | null;
  /** Nilai resmi dari realisasi_kpi (total ÷ HK aktual); `realisasi` = rata-rata berjalan di periode aktif. */
  realisasi_resmi: number;
  hari_berjalan: number;
};

/** Achievement satu karyawan (7 KPI urut EC P1 … HK). */
export type AchievementKaryawan = Pick<
  BarisAchievement,
  | "karyawan_id"
  | "id_karyawan"
  | "nama"
  | "status_karyawan"
  | "hk_target"
  | "hk_aktual"
  | "sisa_hk"
  | "hari_berjalan"
  | "badge_keseluruhan"
  | "ada_target"
  | "ada_rekap"
  | "is_override"
  | "status_kpi"
> & { kpi: BarisAchievement[] };

/** Kelompokkan baris per karyawan; urutan karyawan dari server (paling tertinggal dulu) dipertahankan. */
export function kelompokkanAchievement(baris: BarisAchievement[]): AchievementKaryawan[] {
  const peta = new Map<string, AchievementKaryawan>();
  for (const b of baris) {
    let k = peta.get(b.karyawan_id);
    if (!k) {
      k = {
        karyawan_id: b.karyawan_id,
        id_karyawan: b.id_karyawan,
        nama: b.nama,
        status_karyawan: b.status_karyawan,
        hk_target: b.hk_target,
        hk_aktual: b.hk_aktual,
        sisa_hk: b.sisa_hk,
        hari_berjalan: b.hari_berjalan,
        badge_keseluruhan: b.badge_keseluruhan,
        ada_target: b.ada_target,
        ada_rekap: b.ada_rekap,
        is_override: b.is_override,
        status_kpi: b.status_kpi,
        kpi: [],
      };
      peta.set(b.karyawan_id, k);
    }
    k.kpi.push(b);
  }
  for (const k of peta.values()) k.kpi.sort((a, b) => a.urutan - b.urutan);
  return [...peta.values()];
}

/** Keterangan realisasi resmi; hanya bila berbeda dari angka utama (rata-rata berjalan). */
export function teksResmi(b: Pick<BarisAchievement, "realisasi" | "realisasi_resmi">): string | null {
  return b.realisasi === b.realisasi_resmi ? null : `resmi: ${b.realisasi_resmi.toLocaleString("id-ID")} (÷ HK aktual)`;
}

/** Info periode: "Hari berjalan 3 · HK aktual 2 · Sisa HK 17". */
export function teksInfoPeriode(k: Pick<AchievementKaryawan, "hari_berjalan" | "hk_aktual" | "sisa_hk">): string {
  return `Hari berjalan ${k.hari_berjalan} · HK aktual ${k.hk_aktual} · Sisa HK ${k.sisa_hk}`;
}

export const LABEL_BADGE: Record<BadgeAchievement, string> = {
  over: "Over",
  tercapai: "Tercapai",
  hampir: "Hampir",
  jauh: "Jauh",
  waktu_habis: "Waktu habis",
  tanpa_target: "Tanpa target",
};

/** Warna status (bukan kuning merek): hijau tercapai/over, oranye hampir, merah jauh/waktu habis, abu tanpa target. */
export const KELAS_BADGE: Record<BadgeAchievement, string> = {
  over: "bg-success text-success-foreground",
  tercapai: "bg-success text-success-foreground",
  hampir: "bg-warning text-warning-foreground",
  jauh: "bg-destructive text-white",
  waktu_habis: "bg-destructive text-white",
  tanpa_target: "bg-muted text-muted-foreground",
};

/** Warna isi progress bar sesuai badge. */
export const KELAS_BAR: Record<BadgeAchievement, string> = {
  over: "bg-success",
  tercapai: "bg-success",
  hampir: "bg-warning",
  jauh: "bg-destructive",
  waktu_habis: "bg-destructive",
  tanpa_target: "bg-muted-foreground/40",
};

export const BADGE_KESELURUHAN: readonly BadgeKeseluruhan[] = ["jauh", "waktu_habis", "hampir", "tercapai", "tanpa_target"];
