import { z } from "zod";

// ---------- Konstanta ----------
export const NAMA_DSO = "Sub DSO Kuningan";
export const PECAHAN = [100_000, 50_000] as const;
export type Pecahan = (typeof PECAHAN)[number];
export const MAKS_HARI_REKAP = 62;
export const PESAN_REKAP_BERUBAH = "Rekap berubah setelah dicetak, cetak ulang bila perlu";

export const JENIS_SETORAN = ["rokok", "kopi"] as const;
export type JenisSetoran = (typeof JENIS_SETORAN)[number];
export const JUDUL_SETORAN: Record<JenisSetoran, string> = {
  rokok: "Rekap Setoran Harian Kanvas",
  kopi: "Rekap Setoran Harian Kanvas Kopi",
};

// ---------- Data dari fungsi database ----------
export type BarisSetoran = {
  no: number;
  karyawan_id: string;
  id_karyawan: string | null;
  nama: string;
  ada_rekap: boolean;
  nominal: number;
  transfer: number;
  biaya: number;
};

/** Hasil pratinjau_setoran / catat_cetak_setoran / ambil_cetak_setoran. */
export type DataSetoran = {
  id?: string;
  tanggal: string;
  jenis: JenisSetoran;
  dicetak_pada?: string;
  dicetak_oleh?: string | null;
  nama_pgl: string | null;
  baris: BarisSetoran[];
  sub_total: number;
  total_transfer: number;
  net_setoran: number;
  total_biaya: number;
  jumlah_fisik: number;
  uang_logam: number;
  uang_kertas: number;
  rincian_pecahan: { nominal: Pecahan; rp: number; lembar: number }[];
  total_pecahan: number;
  selisih_pecahan: number;
  berubah?: boolean;
};

export type RiwayatCetak = {
  id: string;
  jenis: JenisSetoran;
  dicetak_pada: string;
  dicetak_oleh: string | null;
  sub_total: number;
  net_setoran: number;
  jumlah_fisik: number;
  uang_kertas: number;
  selisih_pecahan: number;
  berubah: boolean;
};

export type InfoSetoran = {
  tanggal: string;
  kunci: { terkunci: boolean; dikunci_pada: string; dibuka_pada: string | null; alasan_buka: string | null } | null;
  riwayat: RiwayatCetak[];
  rokok_berubah: boolean;
};

type Pecah = { bal: number | null; slop: number; bks: number } | null;

export type BarisStok = {
  produk_id: string;
  kode: string;
  nama: string;
  label: string;
  kategori: "rokok" | "gonusa";
  satuan: string;
  isi_per_bal: number | null;
  bagian: "rokok" | "gonusa" | "tanpa_bon_awal";
  flat: boolean;
  jumlah_motoris: number;
  qty_per_motoris: number | null;
  bon_awal: number;
  penambahan: number;
  terjual: number;
  nplus: number;
  stok_awal: number;
  penjualan: number;
  sisa: number;
  sisa_pembawaan: number;
  flat_total: number | null;
  keluar_ke_motoris: number;
  penjualan_rekap: number;
  selisih_penjualan: number;
  peringatan: string | null;
  selisih_bon_awal: number | null;
  bawaan_pecah: Pecah;
  sisa_pecah: Pecah;
};

/** Motoris yang punya bon tanggal itu (Σ bon awal + penambahan > 0) dan status rekapnya (keputusan No. 35 B). */
export type RekapMotorisStok = { sudah: number; total: number; belum: { karyawan_id: string; nama: string }[] };

export type DataCetakStok = { tanggal: string; rokok: BarisStok[]; gonusa: BarisStok[]; tanpa_bon_awal: BarisStok[]; rekap_motoris: RekapMotorisStok };

export type ProdukRekap = {
  id: string;
  kode: string;
  nama: string;
  label: string;
  kategori: "rokok" | "gonusa";
  satuan: string;
  isi_per_bal: number | null;
  prioritas: string | null;
};
export type NilaiRekap = { ec: number; qty: number; q?: number | null; nominal?: number };
export type BarisRekapHarian = {
  karyawan_id: string;
  id_karyawan: string | null;
  nama: string;
  ada_rekap: boolean;
  call: number;
  ec_p1: number;
  ec_p2: number;
  nilai: NilaiRekap[];
};
export type DataRekapHarian = {
  tgl_mulai: string;
  tgl_selesai: string;
  produk: ProdukRekap[];
  tanggal: { tanggal: string; baris: BarisRekapHarian[] }[];
};

// ---------- Validasi ----------
const TGL = /^\d{4}-\d{2}-\d{2}$/;
export const skemaTanggal = z
  .string({ message: "Tanggal wajib diisi" })
  .regex(TGL, { message: "Tanggal tidak valid" })
  .refine((t) => !Number.isNaN(Date.parse(`${t}T00:00:00Z`)) && new Date(`${t}T00:00:00Z`).toISOString().startsWith(t), {
    message: "Tanggal tidak valid",
  });

const rupiah = (label: string) =>
  z
    .number({ message: `${label} harus angka` })
    .int({ message: `${label} harus bilangan bulat` })
    .min(0, { message: `${label} tidak boleh negatif` })
    .max(1_000_000_000_000, { message: `${label} terlalu besar` });

const rupiahPecahan = (nominal: Pecahan) =>
  rupiah(`Pecahan ${nominal.toLocaleString("id-ID")}`).refine((v) => v % nominal === 0, {
    message: `Pecahan ${nominal.toLocaleString("id-ID")} harus kelipatan ${nominal.toLocaleString("id-ID")}`,
  });

export const skemaSetoran = z.object({
  tanggal: skemaTanggal,
  jenis: z.enum(JENIS_SETORAN, { message: "Jenis setoran tidak valid" }),
  uang_logam: rupiah("Uang logam"),
  pecahan: z.object({ "100000": rupiahPecahan(100_000), "50000": rupiahPecahan(50_000) }),
});
export type InputSetoran = z.input<typeof skemaSetoran>;

export const skemaBukaKunci = z.object({
  tanggal: skemaTanggal,
  alasan: z
    .string({ message: "Alasan wajib diisi" })
    .trim()
    .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
    .max(200, { message: "Alasan maksimal 200 karakter" }),
});

export const skemaIdCetak = z.string().uuid({ message: "Cetakan tidak valid" });

const HARI_MS = 86_400_000;
export const skemaRentang = z
  .object({ mulai: skemaTanggal, selesai: skemaTanggal })
  .refine((r) => r.selesai >= r.mulai, { message: "Tanggal selesai tidak boleh sebelum tanggal mulai", path: ["selesai"] })
  .refine((r) => (Date.parse(`${r.selesai}T00:00:00Z`) - Date.parse(`${r.mulai}T00:00:00Z`)) / HARI_MS + 1 <= MAKS_HARI_REKAP, {
    message: `Rentang maksimal ${MAKS_HARI_REKAP} hari`,
    path: ["selesai"],
  });

export const skemaBulanTahun = z.object({
  bulan: z.coerce.number().int().min(1).max(12),
  tahun: z.coerce.number().int().min(2020).max(2100),
});

/** "100000" → "100.000" (tampilan). */
export function labelPecahan(n: number): string {
  return n.toLocaleString("id-ID");
}

/** Jumlah lembar untuk tampilan input (angka resmi dari server). */
export function lembarTampilan(rp: number, nominal: number): number {
  return Number.isFinite(rp) && rp > 0 ? Math.floor(rp / nominal) : 0;
}
