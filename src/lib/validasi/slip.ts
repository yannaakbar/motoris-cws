import { z } from "zod";

export type StatusSlip = "draft" | "final" | "dibayar";

export const LABEL_STATUS_SLIP: Record<StatusSlip, string> = { draft: "Draft", final: "Final", dibayar: "Dibayar" };

export const KOLOM_SLIP =
  "id, karyawan_id, bulan, tahun, nomor, nomor_slip, insentif_id, hk_target, hk_aktual, hk_target_manual, hk_aktual_manual, gaji_pokok, uang_bensin, uang_makan, tunjangan_tetap, insentif, total_penerimaan, pph21, bpjs_tk, bpjs_kes, jaminan, biaya_transfer, total_potongan, diterima, status, final_pada, dibayar_pada, pdf_path, nama, id_karyawan, jabatan, dso, bank, status_karyawan, tgl_mulai, tgl_selesai, tanggal_bayar, hk_target_periode, persen_bpjs_tk, persen_bpjs_kes, peringatan, sumber" as const;

/** Baris v_slip_gaji. persen_bpjs_* dan peringatan null untuk motoris. */
export type BarisSlip = {
  id: string;
  karyawan_id: string;
  bulan: number;
  tahun: number;
  nomor: number;
  nomor_slip: string;
  insentif_id: string | null;
  hk_target: number;
  hk_aktual: number;
  hk_target_manual: boolean;
  hk_aktual_manual: boolean;
  gaji_pokok: number;
  uang_bensin: number;
  uang_makan: number;
  tunjangan_tetap: number;
  insentif: number;
  total_penerimaan: number;
  pph21: number;
  bpjs_tk: number;
  bpjs_kes: number;
  jaminan: number;
  biaya_transfer: number;
  total_potongan: number;
  diterima: number;
  status: StatusSlip;
  final_pada: string | null;
  dibayar_pada: string | null;
  pdf_path: string | null;
  /** migrasi = arsip v1.3 dari sheet: hanya-baca, tanpa PDF. */
  sumber: "sistem" | "migrasi";
  nama: string;
  id_karyawan: string | null;
  jabatan: string | null;
  dso: string | null;
  bank: string | null;
  status_karyawan: "aktif" | "nonaktif";
  tgl_mulai: string;
  tgl_selesai: string;
  tanggal_bayar: string;
  hk_target_periode: number;
  persen_bpjs_tk: number | null;
  persen_bpjs_kes: number | null;
  peringatan: string[] | null;
};

/** Hasil info_periode_gaji. */
export type InfoPeriodeGaji = {
  id: string | null;
  bulan: number;
  tahun: number;
  tgl_mulai: string;
  tgl_selesai: string;
  tanggal_bayar: string;
  hk_target: number;
  hk_target_manual: boolean;
  hk_target_otomatis: number;
  tersimpan: boolean;
  jumlah: { draft: number; final: number; dibayar: number; hk_manual: number };
};

/** Hasil generate_slip. */
export type HasilGenerateSlip = { dibuat: number; dilewati: number; peringatan: string[] };

/** Label persen BPJS: 3 → "3%", 0.5 → "0,5%". */
export function labelPersen(nilai: number | null): string {
  return nilai == null ? "" : `${String(Number(nilai)).replace(".", ",")}%`;
}

export const PENERIMAAN: { kunci: keyof BarisSlip; label: string }[] = [
  { kunci: "gaji_pokok", label: "Gaji Pokok" },
  { kunci: "uang_bensin", label: "Uang Bensin" },
  { kunci: "uang_makan", label: "Uang Makan" },
  { kunci: "tunjangan_tetap", label: "Tunjangan Tetap" },
  { kunci: "insentif", label: "Insentif KPI" },
];

/** Baris potongan dengan label BPJS berpersen (persen kosong bila tidak terbaca, mis. di sisi motoris). */
export function daftarPotongan(s: Pick<BarisSlip, "persen_bpjs_tk" | "persen_bpjs_kes">): { kunci: keyof BarisSlip; label: string }[] {
  const tk = labelPersen(s.persen_bpjs_tk);
  const kes = labelPersen(s.persen_bpjs_kes);
  return [
    { kunci: "pph21", label: "PPh 21" },
    { kunci: "bpjs_tk", label: `BPJS Ketenagakerjaan${tk ? ` (${tk})` : ""}` },
    { kunci: "bpjs_kes", label: `BPJS Kesehatan${kes ? ` (${kes})` : ""}` },
    { kunci: "jaminan", label: "Jaminan" },
    { kunci: "biaya_transfer", label: "Biaya Transfer" },
  ];
}

const skemaId = (pesan: string) => z.string().uuid({ message: pesan });
const skemaTanggal = (pesan: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: pesan });
const skemaBulan = z.number().int().min(1, { message: "Bulan tidak valid" }).max(12, { message: "Bulan tidak valid" });
const skemaTahun = z.number().int().min(2020, { message: "Tahun tidak valid" }).max(2100, { message: "Tahun tidak valid" });
const skemaHk = (label: string) =>
  z
    .number({ message: `${label} harus bilangan bulat 0–31` })
    .int({ message: `${label} harus bilangan bulat 0–31` })
    .min(0, { message: `${label} harus bilangan bulat 0–31` })
    .max(31, { message: `${label} harus bilangan bulat 0–31` })
    .nullable();

const skemaAlasan = z
  .string({ message: "Alasan wajib diisi" })
  .trim()
  .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
  .max(200, { message: "Alasan maksimal 200 karakter" });

export const skemaPeriodeGaji = z
  .object({
    bulan: skemaBulan,
    tahun: skemaTahun,
    tgl_mulai: skemaTanggal("Tanggal mulai tidak valid"),
    tgl_selesai: skemaTanggal("Tanggal selesai tidak valid"),
    tanggal_bayar: skemaTanggal("Tanggal bayar tidak valid"),
    hk_target: skemaHk("HK target"),
  })
  .refine((d) => d.tgl_selesai >= d.tgl_mulai, { message: "Tanggal selesai harus sama atau sesudah tanggal mulai", path: ["tgl_selesai"] });
export type InputPeriodeGaji = z.input<typeof skemaPeriodeGaji>;

export const skemaGenerateSlip = z.object({
  bulan: skemaBulan,
  tahun: skemaTahun,
  karyawan_id: skemaId("Motoris tidak valid").nullable(),
});
export type InputGenerateSlip = z.input<typeof skemaGenerateSlip>;

export const skemaUbahDraft = z.object({
  id: skemaId("Slip tidak valid"),
  hk_target: skemaHk("HK target"),
  hk_aktual: skemaHk("HK aktual"),
  pph21: z
    .number({ message: "PPh 21 harus Rupiah bulat ≥ 0" })
    .int({ message: "PPh 21 harus Rupiah bulat ≥ 0" })
    .min(0, { message: "PPh 21 harus Rupiah bulat ≥ 0" })
    .max(1_000_000_000_000, { message: "PPh 21 terlalu besar" }),
});
export type InputUbahDraft = z.input<typeof skemaUbahDraft>;

const skemaIds = z.array(skemaId("Slip tidak valid")).min(1, { message: "Pilih minimal satu slip" }).max(500, { message: "Terlalu banyak slip dipilih" });

export const skemaFinalkan = z.object({ ids: skemaIds });
export type InputFinalkan = z.input<typeof skemaFinalkan>;

export const skemaTandaiSlip = z.object({ ids: skemaIds, tanggal: skemaTanggal("Tanggal bayar tidak valid") });
export type InputTandaiSlip = z.input<typeof skemaTandaiSlip>;

export const skemaAlasanSlip = z.object({ id: skemaId("Slip tidak valid"), alasan: skemaAlasan });
export type InputAlasanSlip = z.input<typeof skemaAlasanSlip>;

export const skemaIdSlip = skemaId("Slip tidak valid");

// ---------- Aset slip (gambar header, footer, tanda tangan) ----------

export const JENIS_ASET = ["header", "footer", "ttd"] as const;
export type JenisAset = (typeof JENIS_ASET)[number];
export const KOLOM_ASET: Record<JenisAset, "gambar_header_path" | "gambar_footer_path" | "gambar_ttd_path"> = {
  header: "gambar_header_path",
  footer: "gambar_footer_path",
  ttd: "gambar_ttd_path",
};
export const LABEL_ASET: Record<JenisAset, string> = { header: "Gambar header", footer: "Gambar footer", ttd: "Tanda tangan pimpinan" };
export const ASET_MAKS_BYTE = 1024 * 1024;
export const ASET_TIPE = ["image/png", "image/jpeg"] as const;

export const skemaJenisAset = z.enum(JENIS_ASET, { message: "Jenis gambar tidak valid" });

/** Validasi file gambar (dipakai di client & server). Pesan galat atau null. */
export function cekFileAset(file: { type: string; size: number } | null | undefined): string | null {
  if (!file || file.size === 0) return "Pilih file gambar";
  if (!(ASET_TIPE as readonly string[]).includes(file.type)) return "Gambar harus PNG atau JPG";
  if (file.size > ASET_MAKS_BYTE) return "Ukuran gambar maksimal 1 MB";
  return null;
}
