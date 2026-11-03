import { z } from "zod";

export const QTY_MAKS = 1_000_000;

export const KOLOM_PRODUK_BON = "id, kode, nama, kategori, satuan, is_flat, flat_per_motoris, flat_total_gudang, urutan" as const;
export const KOLOM_STOK = "karyawan_id, produk_id, bon_awal, penambahan, terjual, nplus, koreksi, sisa" as const;

export type KategoriProduk = "rokok" | "gonusa";

export type BarisProdukBon = {
  id: string;
  kode: string;
  nama: string;
  kategori: KategoriProduk;
  satuan: string;
  is_flat: boolean;
  flat_per_motoris: number | null;
  flat_total_gudang: number | null;
  urutan: number;
};

export type BarisMotorisBon = { id: string; id_karyawan: string | null; nama: string };

export type BarisStok = {
  karyawan_id: string;
  produk_id: string;
  bon_awal: number;
  penambahan: number;
  terjual: number;
  nplus: number;
  koreksi: number;
  sisa: number;
};

export type BarisPenambahan = {
  id: string;
  karyawan_id: string;
  produk_id: string;
  qty: number;
  dibuat_pada: string;
  oleh: string | null;
};

/** Pasangan karyawan-produk yang punya baris bon awal (hasil generate) pada tanggal itu. */
export type BarisBonAwal = { karyawan_id: string; produk_id: string };

export type BarisBonHarian = { produk_id: string; qty_per_motoris: number; sisa_pembawaan: number; flat_total: number | null };

export const LABEL_KATEGORI: Record<KategoriProduk, string> = { rokok: "Rokok", gonusa: "Gonusa" };

/** "2026-10-31" → true bila Sabtu/Minggu (keputusan No. 11). */
export function hariLibur(tanggal: string): boolean {
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  return hari === 0 || hari === 6;
}

export function tanggalValid(tanggal: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return false;
  const d = new Date(`${tanggal}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === tanggal;
}

/** Teks isian jumlah → angka. "" → null; selain digit → NaN. */
export function teksKeQty(teks: string): number | null {
  const t = teks.trim();
  if (t === "") return null;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

/** Pesan galat satu jumlah, atau null bila valid (bilangan bulat 0–1.000.000). */
export function periksaQty(nilai: number): string | null {
  if (Number.isNaN(nilai)) return "Harus angka";
  if (!Number.isInteger(nilai)) return "Harus bilangan bulat";
  if (nilai < 0) return "Tidak boleh negatif";
  if (nilai > QTY_MAKS) return "Terlalu besar";
  return null;
}

/** Hanya digit, maksimal 7 karakter. */
export function saringQty(teks: string): string {
  return teks.replace(/\D/g, "").slice(0, 7);
}

const skemaTanggal = z
  .string()
  .refine(tanggalValid, { message: "Tanggal tidak valid" })
  .refine((t) => !hariLibur(t), { message: "Sabtu/Minggu bukan hari kerja" });

const skemaQty = z.number({ message: "Jumlah harus angka" }).superRefine((v, ctx) => {
  const pesan = periksaQty(v);
  if (pesan) ctx.addIssue({ code: "custom", message: `Jumlah: ${pesan.toLowerCase()}` });
});

const skemaId = (pesan: string) => z.string().uuid({ message: pesan });

function unik<T>(ambil: (x: T) => string, pesan: string) {
  return (daftar: T[], ctx: z.RefinementCtx) => {
    if (new Set(daftar.map(ambil)).size !== daftar.length) ctx.addIssue({ code: "custom", message: pesan });
  };
}

const skemaItemQty = z.object({ produk_id: skemaId("Produk tidak valid"), qty: skemaQty });

export const skemaGenerateBon = z.object({
  tanggal: skemaTanggal,
  items: z
    // flat_total tidak dikirim = baris baru pakai bawaan produk, baris lama tidak berubah; null = aturan lama (keputusan No. 32).
    .array(skemaItemQty.extend({ flat_total: skemaQty.nullable().optional() }))
    .min(1, "Pilih minimal satu produk")
    .max(200)
    .superRefine(unik((i) => i.produk_id, "Satu produk muncul lebih dari sekali")),
  karyawan_ids: z
    .array(skemaId("Motoris tidak valid"))
    .min(1, "Pilih minimal satu motoris penerima")
    .max(500)
    .superRefine(unik((k) => k, "Penerima dobel")),
});
export type InputGenerateBon = z.infer<typeof skemaGenerateBon>;

export const skemaSimpanBonKaryawan = z.object({
  tanggal: skemaTanggal,
  karyawan_id: skemaId("Karyawan tidak valid"),
  items: z
    .array(
      z
        .object({
          produk_id: skemaId("Produk tidak valid"),
          bon_awal: skemaQty.optional(),
          penambahan: skemaQty.optional(),
        })
        .refine((i) => i.bon_awal !== undefined || (i.penambahan ?? 0) > 0, { message: "Tidak ada perubahan" }),
    )
    .min(1, "Tidak ada perubahan untuk disimpan")
    .max(200)
    .superRefine(unik((i) => i.produk_id, "Satu produk muncul lebih dari sekali")),
});
export type InputSimpanBonKaryawan = z.infer<typeof skemaSimpanBonKaryawan>;

export const skemaHapusPenambahan = z.object({ id: skemaId("Penambahan tidak valid") });

export const skemaSisaPembawaan = z.object({
  tanggal: skemaTanggal,
  items: z
    .array(skemaItemQty)
    .min(1, "Tidak ada perubahan untuk disimpan")
    .max(200)
    .superRefine(unik((i) => i.produk_id, "Satu produk muncul lebih dari sekali")),
});
export type InputSisaPembawaan = z.infer<typeof skemaSisaPembawaan>;

export const skemaUbahFlatTotal = z.object({
  tanggal: skemaTanggal,
  produk_id: skemaId("Produk tidak valid"),
  flat_total: skemaQty.nullable(),
});
export type InputUbahFlatTotal = z.infer<typeof skemaUbahFlatTotal>;

export const skemaSetPenambahan = z.object({
  tanggal: skemaTanggal,
  karyawan_id: skemaId("Karyawan tidak valid"),
  produk_id: skemaId("Produk tidak valid"),
  qty: skemaQty,
});
export type InputSetPenambahan = z.infer<typeof skemaSetPenambahan>;

// Satu sel tab Setting jatah (keputusan No. 34). null = dikosongkan.
export const skemaSettingJatah = z.discriminatedUnion("kolom", [
  z.object({ produk_id: skemaId("Produk tidak valid"), kolom: z.literal("is_flat"), nilai: z.boolean() }),
  z.object({
    produk_id: skemaId("Produk tidak valid"),
    kolom: z.enum(["flat_total_gudang", "flat_per_motoris"]),
    nilai: skemaQty.nullable(),
  }),
]);
export type InputSettingJatah = z.infer<typeof skemaSettingJatah>;

/** Urutkan produk: rokok dulu, lalu Gonusa; dalam kategori sesuai `urutan`. */
export function urutkanProduk<T extends Pick<BarisProdukBon, "kategori" | "urutan" | "nama">>(daftar: T[]): T[] {
  const bobot: Record<KategoriProduk, number> = { rokok: 0, gonusa: 1 };
  return [...daftar].sort((a, b) => bobot[a.kategori] - bobot[b.kategori] || a.urutan - b.urutan || a.nama.localeCompare(b.nama));
}
