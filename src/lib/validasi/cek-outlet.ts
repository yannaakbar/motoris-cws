import { z } from "zod";
import type { StatusOutlet } from "./outlet";

// Batas & aturan cek outlet (0030, keputusan No. 37).
export const BATAS_OUTLET_CEK = 100;
export const JARAK_PERINGATAN_M = 200;
export const MAKS_CATATAN = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const skemaUuid = z.string().regex(UUID, { message: "ID tidak valid" });

export const STATUS_CEK = ["rencana", "berjalan", "selesai"] as const;
export type StatusCek = (typeof STATUS_CEK)[number];

export const STATUS_ITEM = ["belum", "sudah_dicek", "tutup", "tidak_ditemukan"] as const;
export type StatusItem = (typeof STATUS_ITEM)[number];
/** Status yang bisa dipilih di lembar cek (belum hanya lewat koreksi). */
export const STATUS_HASIL = ["sudah_dicek", "tutup", "tidak_ditemukan"] as const;

export const LABEL_STATUS_ITEM: Record<StatusItem, string> = {
  belum: "Belum",
  sudah_dicek: "Sudah dicek",
  tutup: "Tutup",
  tidak_ditemukan: "Tidak ditemukan",
};

export const LABEL_STATUS_CEK: Record<StatusCek, string> = {
  rencana: "Rencana",
  berjalan: "Berjalan",
  selesai: "Selesai",
};

export const skemaDaftarCek = z.object({
  nama: z.string().trim().min(1, { message: "Nama daftar cek wajib diisi" }).max(100, { message: "Nama maksimal 100 karakter" }),
  tanggal_rencana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Tanggal rencana wajib diisi" }),
});
export type InputDaftarCek = z.input<typeof skemaDaftarCek>;

export const skemaIdsOutlet = z
  .array(skemaUuid)
  .min(1, { message: "Pilih minimal 1 outlet" })
  .max(BATAS_OUTLET_CEK, { message: `Maksimal ${BATAS_OUTLET_CEK} outlet per daftar cek` });

export const skemaUrutan = z.array(skemaUuid).min(1).max(BATAS_OUTLET_CEK);

const koordinat = z.number().finite();

export const skemaHasilCek = z
  .object({
    itemId: skemaUuid,
    status: z.enum(STATUS_ITEM),
    catatan: z.string().trim().max(MAKS_CATATAN, { message: `Catatan maksimal ${MAKS_CATATAN} karakter` }),
    fotoPath: z.string().nullable(),
    lat: koordinat.nullable(),
    lng: koordinat.nullable(),
    akurasi: z.number().finite().nonnegative().nullable(),
    keteranganGps: z.string().trim().max(200).nullable(),
    alasan: z.string().trim().max(300, { message: "Alasan maksimal 300 karakter" }).nullable(),
    koreksi: z.boolean(),
  })
  .refine((d) => (d.lat === null) === (d.lng === null), { message: "Lokasi GPS tidak lengkap", path: ["lat"] })
  .refine((d) => d.koreksi || d.status !== "belum", { message: "Pilih status hasil cek", path: ["status"] })
  .refine((d) => !d.koreksi || !!d.alasan, { message: "Alasan koreksi wajib diisi", path: ["alasan"] });
export type InputHasilCek = z.input<typeof skemaHasilCek>;

// ---------- Tipe data dari fungsi 0030 ----------
export type RingkasCek = {
  id: string;
  nama: string;
  tanggal_rencana: string;
  status: StatusCek;
  dibuat_oleh_nama: string | null;
  dibuat_pada: string;
  total: number;
  dikunjungi: number;
  sudah_dicek: number;
  tutup: number;
  tidak_ditemukan: number;
};

export type OutletItemCek = {
  id: string;
  nama_outlet: string;
  kode_outlet: string | null;
  zona: string | null;
  sektor: string | null;
  alamat_outlet: string | null;
  lat: number;
  lng: number;
  status: StatusOutlet;
  foto_path: string | null;
};

export type ItemCek = {
  id: string;
  urutan: number;
  status: StatusItem;
  catatan_temuan: string | null;
  foto_path: string | null;
  lat: number | null;
  lng: number | null;
  akurasi_gps_m: number | null;
  keterangan_gps: string | null;
  dicek_pada: string | null;
  dicek_oleh_nama: string | null;
  jarak_m: number | null;
  outlet: OutletItemCek;
};

export type DetailCek = {
  cek: {
    id: string;
    nama: string;
    tanggal_rencana: string;
    status: StatusCek;
    dibuat_oleh_nama: string | null;
    dibuat_pada: string;
    diubah_pada: string;
  };
  item: ItemCek[];
};

export type RiwayatCek = {
  id: string;
  cek: { id: string; nama: string; tanggal_rencana: string };
  status: Exclude<StatusItem, "belum">;
  catatan_temuan: string | null;
  foto_path: string | null;
  dicek_pada: string;
  dicek_oleh_nama: string | null;
  jarak_m: number | null;
  akurasi_gps_m: number | null;
  keterangan_gps: string | null;
};

export function formatJarak(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}
