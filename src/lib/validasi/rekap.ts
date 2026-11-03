import { z } from "zod";

// Batas sama dengan fungsi Postgres _simpan_rekap.
export const BATAS = { call: 10_000, ec: 10_000, qty: 1_000_000, rupiah: 1_000_000_000 } as const;

export type Prioritas = "p1" | "p2";
export const LABEL_PRIORITAS: Record<Prioritas, string> = { p1: "P1", p2: "P2" };

export type ItemRekap = { produk_id: string; ec: number; qty: number };

export type DataRekap = {
  call: number;
  ec_p1: number;
  ec_p2: number;
  tunai_gonusa: number;
  nplus: number;
  transfer: number;
  biaya: number;
  items: ItemRekap[];
};

/** Produk yang tampil di form rekap: punya stok pada tanggal itu atau sudah ada di rekap. */
export type ProdukRekap = {
  id: string;
  kode: string;
  nama: string;
  kategori: "rokok" | "gonusa";
  satuan: string;
  prioritas: Prioritas | null;
  urutan: number;
  /** Harga berlaku tanggal rekap (tampilan saja; nominal resmi dihitung server). */
  harga: number | null;
  /** Stok yang bisa dipakai rekap ini = sisa + QTY (dan N+) rekap ini yang sudah tersimpan. */
  tersedia: number;
};

const bulat = (label: string, maks: number) =>
  z
    .number({ message: `${label} harus angka` })
    .int({ message: `${label} harus bilangan bulat` })
    .min(0, { message: `${label} tidak boleh negatif` })
    .max(maks, { message: `${label} terlalu besar` });

export const skemaItemRekap = z
  .object({
    produk_id: z.string().uuid({ message: "Produk tidak valid" }),
    ec: bulat("EC", BATAS.ec),
    qty: bulat("QTY", BATAS.qty),
  })
  .refine((i) => i.ec <= i.qty, { message: "EC tidak boleh melebihi QTY", path: ["ec"] });

export const skemaDataRekap = z.object({
  call: bulat("Call", BATAS.call).min(1, { message: "Call minimal 1" }),
  ec_p1: bulat("EC P1", BATAS.ec),
  ec_p2: bulat("EC P2", BATAS.ec),
  tunai_gonusa: bulat("Setoran tunai Gonusa", BATAS.rupiah),
  nplus: bulat("N+", BATAS.qty),
  transfer: bulat("Transfer", BATAS.rupiah),
  biaya: bulat("Biaya", BATAS.rupiah),
  items: z
    .array(skemaItemRekap)
    .max(200)
    .superRefine((daftar, ctx) => {
      if (new Set(daftar.map((i) => i.produk_id)).size !== daftar.length)
        ctx.addIssue({ code: "custom", message: "Satu produk muncul lebih dari sekali" });
    }),
});

const skemaAlasan = z
  .string({ message: "Alasan wajib diisi" })
  .trim()
  .min(3, { message: "Alasan wajib diisi (min. 3 karakter)" })
  .max(200, { message: "Alasan maksimal 200 karakter" });

const skemaTanggal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Tanggal tidak valid" });

export const skemaKoreksiRekap = z.object({
  karyawan_id: z.string().uuid({ message: "Karyawan tidak valid" }),
  tanggal: skemaTanggal,
  data: skemaDataRekap,
  alasan: skemaAlasan,
});

export const skemaHapusRekap = z.object({ id: z.string().uuid({ message: "Rekap tidak valid" }), alasan: skemaAlasan });

// ---------- Isian form (teks) ----------
export const FIELD_ANGKA = ["call", "ec_p1", "ec_p2", "tunai_gonusa", "nplus", "transfer", "biaya"] as const;
export type FieldAngka = (typeof FIELD_ANGKA)[number];

export type IsianRekap = Record<FieldAngka, string> & { items: Record<string, { ec: string; qty: string }> };

export const ISIAN_KOSONG: IsianRekap = {
  call: "",
  ec_p1: "",
  ec_p2: "",
  tunai_gonusa: "",
  nplus: "",
  transfer: "",
  biaya: "",
  items: {},
};

/** Hanya digit (input angka di HP). */
export function saringAngka(teks: string, panjang = 10): string {
  return teks.replace(/\D/g, "").slice(0, panjang);
}

const angka = (t: string | undefined) => (t && t.trim() !== "" ? Number(t) : 0);

export function isianKeData(isian: IsianRekap): DataRekap {
  return {
    call: angka(isian.call),
    ec_p1: angka(isian.ec_p1),
    ec_p2: angka(isian.ec_p2),
    tunai_gonusa: angka(isian.tunai_gonusa),
    nplus: angka(isian.nplus),
    transfer: angka(isian.transfer),
    biaya: angka(isian.biaya),
    items: Object.entries(isian.items)
      .map(([produk_id, i]) => ({ produk_id, ec: angka(i.ec), qty: angka(i.qty) }))
      .filter((i) => i.ec > 0 || i.qty > 0),
  };
}

export function dataKeIsian(data: DataRekap): IsianRekap {
  const s = (n: number) => (n ? String(n) : "");
  return {
    call: s(data.call),
    ec_p1: s(data.ec_p1),
    ec_p2: s(data.ec_p2),
    tunai_gonusa: s(data.tunai_gonusa),
    nplus: s(data.nplus),
    transfer: s(data.transfer),
    biaya: s(data.biaya),
    items: Object.fromEntries(data.items.map((i) => [i.produk_id, { ec: s(i.ec), qty: s(i.qty) }])),
  };
}

/** Ringkasan rekap yang tersimpan, dibaca server setelah simpan (dialog motoris). */
export type RingkasanRekap = {
  tanggal: string;
  call: number;
  total_qty_rokok: number;
  total_nominal_rokok: number;
  tunai_gonusa: number;
  diperbarui: boolean;
};

export type KolomRekapTotal = {
  id: string;
  karyawan_id: string;
  tanggal: string;
  call: number;
  ec_p1: number;
  ec_p2: number;
  tunai_gonusa: number;
  nplus: number;
  nplus_produk_id: string | null;
  transfer: number;
  biaya: number;
  total_qty_rokok: number;
  total_nominal_rokok: number;
  total_qty_kopi: number;
  total_ec_gdp: number;
  diubah_pada: string;
};

export const KOLOM_REKAP_TOTAL =
  "id, karyawan_id, tanggal, call, ec_p1, ec_p2, tunai_gonusa, nplus, nplus_produk_id, transfer, biaya, total_qty_rokok, total_nominal_rokok, total_qty_kopi, total_ec_gdp, diubah_pada" as const;
