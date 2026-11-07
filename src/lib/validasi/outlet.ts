import { z } from "zod";

// Batas wilayah Indonesia (sama dengan constraint outlet_koordinat_indonesia di 0029).
export const BATAS_INDONESIA = { latMin: -11, latMax: 6, lngMin: 95, lngMax: 141 } as const;
// Pusat peta bawaan: Kuningan, Jawa Barat.
export const PUSAT_BAWAAN: [number, number] = [-6.976, 108.483];

export const BATAS_UKURAN_FOTO = 1024 * 1024; // 1 MB
export const PER_HALAMAN_OUTLET = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const skemaIdOutlet = z.string().regex(UUID, { message: "ID outlet tidak valid" });

export function polaKeyFoto(outletId: string): RegExp {
  return new RegExp(`^outlet/${outletId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$`);
}

export function dalamIndonesia(lat: number, lng: number): boolean {
  return (
    lat >= BATAS_INDONESIA.latMin && lat <= BATAS_INDONESIA.latMax && lng >= BATAS_INDONESIA.lngMin && lng <= BATAS_INDONESIA.lngMax
  );
}

const teksOpsional = (maks: number, label: string) =>
  z.string().trim().max(maks, { message: `${label} maksimal ${maks} karakter` });

const angkaKoordinat = z
  .string()
  .trim()
  .refine((v) => v === "" || Number.isFinite(Number(v.replace(",", "."))), { message: "Harus berupa angka" });

// Input form (semua string, seperti nilai <input>).
export const skemaOutlet = z
  .object({
    nama_outlet: z.string().trim().min(1, { message: "Nama outlet wajib diisi" }).max(200, { message: "Nama maksimal 200 karakter" }),
    kode_outlet: teksOpsional(50, "Kode"),
    zona: teksOpsional(100, "Zona"),
    sektor: teksOpsional(100, "Sektor"),
    alamat_outlet: teksOpsional(500, "Alamat"),
    lat: angkaKoordinat,
    lng: angkaKoordinat,
  })
  .superRefine((d, ctx) => {
    if ((d.lat === "") !== (d.lng === "")) {
      ctx.addIssue({ code: "custom", path: [d.lat === "" ? "lat" : "lng"], message: "Latitude dan longitude harus diisi berpasangan" });
      return;
    }
    if (d.lat !== "") {
      const lat = Number(d.lat.replace(",", "."));
      const lng = Number(d.lng.replace(",", "."));
      if (Number.isFinite(lat) && Number.isFinite(lng) && !dalamIndonesia(lat, lng)) {
        ctx.addIssue({ code: "custom", path: ["lat"], message: "Titik GPS di luar wilayah Indonesia" });
      }
    }
  });

export type InputOutlet = z.input<typeof skemaOutlet>;

/** Ubah input form menjadi payload jsonb untuk simpan_outlet. */
export function payloadOutlet(d: InputOutlet) {
  const angka = (v: string) => (v.trim() === "" ? null : Number(v.trim().replace(",", ".")));
  return {
    nama_outlet: d.nama_outlet.trim(),
    kode_outlet: d.kode_outlet.trim(),
    zona: d.zona.trim(),
    sektor: d.sektor.trim(),
    alamat_outlet: d.alamat_outlet.trim(),
    lat: angka(d.lat),
    lng: angka(d.lng),
  };
}

export const skemaAlasanNonaktif = z
  .string()
  .trim()
  .min(3, { message: "Alasan minimal 3 karakter" })
  .max(300, { message: "Alasan maksimal 300 karakter" });

// Filter daftar & peta dari URL.
export const STATUS_OUTLET = ["aktif", "nonaktif"] as const;
export type StatusOutlet = (typeof STATUS_OUTLET)[number];

export const skemaFilterOutlet = z.object({
  zona: z.string().trim().max(100).optional().catch(undefined),
  sektor: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(STATUS_OUTLET).optional().catch(undefined),
  cari: z.string().trim().max(100).optional().catch(undefined),
  hal: z.coerce.number().int().min(1).max(10000).optional().catch(undefined),
});
export type FilterOutlet = z.infer<typeof skemaFilterOutlet>;

// ---------- Tipe data dari fungsi 0029 ----------
export type BarisOutlet = {
  id: string;
  zona: string | null;
  sektor: string | null;
  kode_outlet: string | null;
  nama_outlet: string;
  alamat_outlet: string | null;
  lat: number | null;
  lng: number | null;
  ada_foto: boolean;
  status: StatusOutlet;
  diubah_pada: string;
};

export type HalamanOutlet = { total: number; baris: BarisOutlet[] };

/** [id, lat, lng, nama, kode, ada_foto] */
export type TitikOutlet = [string, number, number, string, string | null, boolean];

export type InfoOutlet = {
  zona: string[];
  sektor: { zona: string | null; sektor: string }[];
  total: number;
  aktif: number;
  nonaktif: number;
  tanpa_koordinat: number;
  tanpa_foto: number;
};

export type DetailOutlet = {
  id: string;
  zona: string | null;
  sektor: string | null;
  kode_outlet: string | null;
  nama_outlet: string;
  alamat_outlet: string | null;
  lat: number | null;
  lng: number | null;
  foto_path: string | null;
  status: StatusOutlet;
  alasan_nonaktif: string | null;
  dinonaktifkan_pada: string | null;
  dibuat_pada: string;
  diubah_pada: string;
};

export const KOLOM_DETAIL_OUTLET =
  "id, zona, sektor, kode_outlet, nama_outlet, alamat_outlet, lat, lng, foto_path, status, alasan_nonaktif, dinonaktifkan_pada, dibuat_pada, diubah_pada";

export function urlArahGoogleMaps(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
