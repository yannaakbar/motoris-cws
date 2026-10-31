import { z } from "zod";

export type StatusKpi = "lolos" | "gugur" | "target_tidak_ada";

export const LABEL_STATUS_KPI: Record<StatusKpi, string> = {
  lolos: "LOLOS",
  gugur: "GUGUR",
  target_tidak_ada: "Target tidak ada",
};

/** Kelas badge status (warna status terpisah dari kuning merek). */
export const KELAS_STATUS_KPI: Record<StatusKpi, string> = {
  lolos: "bg-success text-success-foreground",
  gugur: "bg-destructive text-white",
  target_tidak_ada: "bg-muted text-muted-foreground",
};

export const KOLOM_REALISASI =
  "periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk_aktual, status_kpi, is_override, alasan, dihitung_pada" as const;

export type BarisRealisasi = {
  periode_id: string;
  karyawan_id: string;
  ec_p1: number;
  ec_p2: number;
  ec_gdp: number;
  omset: number;
  call: number;
  kopi: number;
  hk_aktual: number;
  status_kpi: StatusKpi;
  is_override: boolean;
  alasan: string | null;
  dihitung_pada: string;
};

export const KODE_REALISASI = ["ec_p1", "ec_p2", "ec_gdp", "omset", "call", "kopi", "hk_aktual"] as const;
export type KodeRealisasi = (typeof KODE_REALISASI)[number];

const nilai = (label: string, maks: number) =>
  z
    .number({ message: `${label} harus angka` })
    .int({ message: `${label} harus bilangan bulat` })
    .min(0, { message: `${label} tidak boleh negatif` })
    .max(maks, { message: `${label} terlalu besar` });

const skemaAlasan = z
  .string({ message: "Alasan wajib diisi" })
  .trim()
  .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
  .max(200, { message: "Alasan maksimal 200 karakter" });

const id = (pesan: string) => z.string().uuid({ message: pesan });

export const skemaOverride = z.object({
  periode_id: id("Periode tidak valid"),
  karyawan_id: id("Karyawan tidak valid"),
  nilai: z.object({
    ec_p1: nilai("EC P1", 10_000),
    ec_p2: nilai("EC P2", 10_000),
    ec_gdp: nilai("EC GDP", 10_000),
    omset: nilai("Omset", 1_000_000),
    call: nilai("Call", 10_000),
    kopi: nilai("Kopi", 1_000_000),
    hk_aktual: nilai("HK aktual", 100),
  }),
  alasan: skemaAlasan,
});
export type InputOverride = z.input<typeof skemaOverride>;

export const skemaBatalkanOverride = z.object({
  periode_id: id("Periode tidak valid"),
  karyawan_id: id("Karyawan tidak valid"),
  alasan: skemaAlasan,
});

export const skemaHitungUlang = z.object({ periode_id: id("Periode tidak valid") });
