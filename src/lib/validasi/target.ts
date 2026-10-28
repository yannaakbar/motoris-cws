import { z } from "zod";

export const KODE_KPI = ["ec_p1", "ec_p2", "ec_gdp", "omset", "call", "kopi", "hk"] as const;
export type KodeKpi = (typeof KODE_KPI)[number];

export const INFO_KPI: Record<KodeKpi, { label: string; satuan: string; desimal: boolean }> = {
  ec_p1: { label: "EC P1", satuan: "per hari", desimal: false },
  ec_p2: { label: "EC P2", satuan: "per hari", desimal: false },
  ec_gdp: { label: "EC GDP", satuan: "per hari", desimal: false },
  omset: { label: "Omset", satuan: "bks per hari", desimal: false },
  call: { label: "Call", satuan: "per hari", desimal: true },
  kopi: { label: "Kopi", satuan: "total periode", desimal: false },
  hk: { label: "HK", satuan: "hari kerja", desimal: false },
};

/** KPI yang bila 0 membuat status "target tidak ditemukan". */
export const KPI_PENENTU: readonly KodeKpi[] = ["call", "kopi", "hk"];

export const NILAI_MAKS = 1_000_000;
export const HK_TARGET_MAKS = 100;
export const BARIS_MAKS = 500;

export type NilaiTarget = Record<KodeKpi, number>;

/**
 * Teks isian → angka. Koma atau titik sebagai pemisah desimal ("40,5" = 40.5).
 * "" → null; teks bukan angka → NaN.
 */
export function teksKeAngka(teks: string | null | undefined): number | null {
  const t = (teks ?? "").trim().replace(",", ".");
  if (t === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(t)) return Number.NaN;
  return Number(t);
}

/** Pesan galat satu nilai KPI, atau null bila valid. */
export function periksaNilai(kode: KodeKpi, nilai: number): string | null {
  const { label, desimal } = INFO_KPI[kode];
  if (Number.isNaN(nilai)) return `${label} bukan angka`;
  if (nilai < 0) return `${label} tidak boleh negatif`;
  if (kode === "hk" ? nilai > HK_TARGET_MAKS : nilai > NILAI_MAKS) return `${label} terlalu besar`;
  if (!desimal && !Number.isInteger(nilai)) return `${label} harus bilangan bulat`;
  if (desimal && Math.abs(nilai * 100 - Math.round(nilai * 100)) > 1e-9) return `${label} maksimal 2 desimal`;
  return null;
}

const skemaNilai = (kode: KodeKpi) =>
  z.number({ message: `${INFO_KPI[kode].label} bukan angka` }).superRefine((v, ctx) => {
    const pesan = periksaNilai(kode, v);
    if (pesan) ctx.addIssue({ code: "custom", message: pesan });
  });

export const skemaBarisTarget = z.object({
  karyawan_id: z.string().uuid({ message: "Karyawan tidak valid" }),
  ec_p1: skemaNilai("ec_p1"),
  ec_p2: skemaNilai("ec_p2"),
  ec_gdp: skemaNilai("ec_gdp"),
  omset: skemaNilai("omset"),
  call: skemaNilai("call"),
  kopi: skemaNilai("kopi"),
  hk: skemaNilai("hk"),
});

export type BarisTargetKirim = z.output<typeof skemaBarisTarget>;

const skemaAlasanOpsional = z
  .string()
  .trim()
  .max(200, { message: "Alasan maksimal 200 karakter" })
  .optional()
  .transform((v) => (v ? v : null));

export const skemaAlasan = z
  .string({ message: "Alasan wajib diisi" })
  .trim()
  .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
  .max(200, { message: "Alasan maksimal 200 karakter" });

export const skemaSimpanTarget = z
  .object({
    periode_id: z.string().uuid({ message: "Periode tidak valid" }),
    baris: z
      .array(skemaBarisTarget)
      .min(1, { message: "Tidak ada target yang disimpan" })
      .max(BARIS_MAKS, { message: `Maksimal ${BARIS_MAKS} baris sekali simpan` }),
    alasan: skemaAlasanOpsional,
  })
  .refine((d) => new Set(d.baris.map((b) => b.karyawan_id)).size === d.baris.length, {
    message: "Satu karyawan muncul lebih dari sekali",
    path: ["baris"],
  });

export type InputSimpanTarget = z.input<typeof skemaSimpanTarget>;

export const skemaSalinTarget = z
  .object({
    sumber_id: z.string().uuid({ message: "Periode sumber wajib dipilih" }),
    tujuan_id: z.string().uuid({ message: "Periode tujuan tidak valid" }),
    mode: z.enum(["lewati", "timpa"], { message: "Pilih lewati atau timpa" }),
    alasan: skemaAlasanOpsional,
  })
  .refine((d) => d.sumber_id !== d.tujuan_id, { message: "Periode sumber sama dengan tujuan", path: ["sumber_id"] });

export type InputSalinTarget = z.input<typeof skemaSalinTarget>;

export const skemaHapusTarget = z.object({
  id: z.string().uuid({ message: "Target tidak valid" }),
  alasan: skemaAlasan,
});

// ---------- Import CSV ----------
export const KOLOM_CSV = ["id_karyawan", ...KODE_KPI] as const;

/** Satu baris CSV mentah (teks); dicocokkan di server lewat id_karyawan. */
export const skemaBarisCsv = z.object({
  baris_ke: z.number().int().min(1),
  id_karyawan: z.string().max(50),
  nilai: z.record(z.enum(KODE_KPI), z.string().max(30)),
});

export const skemaPratinjauImport = z.object({
  periode_id: z.string().uuid({ message: "Periode tidak valid" }),
  baris: z
    .array(skemaBarisCsv)
    .min(1, { message: "File CSV tidak berisi data" })
    .max(BARIS_MAKS, { message: `Maksimal ${BARIS_MAKS} baris per file` }),
});

export type BarisCsv = z.output<typeof skemaBarisCsv>;

// ---------- Baris data ----------
export type BarisMotoris = { id: string; id_karyawan: string; nama: string };

export type BarisTarget = NilaiTarget & { id: string; karyawan_id: string };

export const KOLOM_TARGET = "id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk";

/** Status satu baris di pratinjau salin/import. */
export type StatusPratinjau = "baru" | "ubah" | "sama" | "dilewati" | "gagal";

export type BarisPratinjau = {
  kunci: string;
  baris_ke?: number;
  id_karyawan: string;
  nama: string | null;
  karyawan_id: string | null;
  nilai: NilaiTarget | null;
  status: StatusPratinjau;
  keterangan?: string;
};

/** Target dianggap tidak ditemukan bila Call, Kopi, atau HK = 0. */
export function targetTidakLengkap(nilai: Pick<NilaiTarget, "call" | "kopi" | "hk">): boolean {
  return KPI_PENENTU.some((k) => Number(nilai[k as "call" | "kopi" | "hk"]) === 0);
}

export function samaNilai(a: NilaiTarget, b: NilaiTarget): boolean {
  return KODE_KPI.every((k) => Number(a[k]) === Number(b[k]));
}
