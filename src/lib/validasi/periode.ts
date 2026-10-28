import { z } from "zod";
import { skemaTanggal } from "./produk";

export type StatusPeriode = "aktif" | "nonaktif" | "ditutup";

export const LABEL_STATUS_PERIODE: Record<StatusPeriode, string> = {
  aktif: "Aktif",
  nonaktif: "Nonaktif",
  ditutup: "Ditutup",
};

export const HK_MAKS = 100;

export const skemaIdPeriode = z.string().uuid({ message: "Periode tidak valid" });

// Form tambah & edit. Tambah: status hanya "aktif" (jadikan aktif) atau "nonaktif".
export const skemaPeriode = z
  .object({
    bulan: z
      .string({ message: "Bulan wajib dipilih" })
      .regex(/^(1[0-2]|[1-9])$/, { message: "Bulan wajib dipilih" })
      .transform(Number),
    tahun: z
      .string({ message: "Tahun wajib diisi" })
      .trim()
      .regex(/^\d{4}$/, { message: "Tahun 4 digit, mis. 2026" })
      .transform(Number)
      .refine((v) => v >= 2020 && v <= 2100, { message: "Tahun 2020–2100" }),
    tgl_mulai: skemaTanggal("Tanggal mulai"),
    tgl_selesai: skemaTanggal("Tanggal selesai"),
    hk_manual: z.boolean(),
    hk_target: z.string().trim().optional(),
    status: z.enum(["aktif", "nonaktif", "ditutup"], { message: "Status tidak valid" }),
  })
  .transform((d, ctx) => {
    if (d.tgl_selesai < d.tgl_mulai) {
      ctx.addIssue({ code: "custom", path: ["tgl_selesai"], message: "Tanggal selesai harus sama atau setelah tanggal mulai" });
      return z.NEVER;
    }
    if (!d.hk_manual) return { ...d, hk_target: null };
    const teks = d.hk_target ?? "";
    if (!/^\d{1,3}$/.test(teks) || Number(teks) > HK_MAKS) {
      ctx.addIssue({ code: "custom", path: ["hk_target"], message: `HK target angka bulat 0–${HK_MAKS}` });
      return z.NEVER;
    }
    if (Number(teks) > jumlahHari(d.tgl_mulai, d.tgl_selesai)) {
      ctx.addIssue({ code: "custom", path: ["hk_target"], message: "HK target melebihi jumlah hari dalam rentang" });
      return z.NEVER;
    }
    return { ...d, hk_target: Number(teks) };
  });

export type InputPeriode = z.input<typeof skemaPeriode>;
export type DataPeriode = z.output<typeof skemaPeriode>;

// Baris dari public.v_periode_kpi.
export type BarisPeriode = {
  id: string;
  bulan: number;
  tahun: number;
  tgl_mulai: string;
  tgl_selesai: string;
  hk_target: number;
  hk_target_manual: boolean;
  status: StatusPeriode;
  jumlah_target: number;
};

export const KOLOM_PERIODE = "id, bulan, tahun, tgl_mulai, tgl_selesai, hk_target, hk_target_manual, status, jumlah_target";

// ---------- Tanggal (YYYY-MM-DD, dihitung di UTC agar tidak geser zona) ----------
const HARI_MS = 86_400_000;
const keUtc = (tgl: string) => Date.parse(`${tgl}T00:00:00Z`);

export function jumlahHari(mulai: string, selesai: string): number {
  return Math.floor((keUtc(selesai) - keUtc(mulai)) / HARI_MS) + 1;
}

/** Pratinjau HK Senin–Jumat (tampilan saja; nilai final dihitung trigger public.hitung_hari_kerja). */
export function hitungHariKerja(mulai: string, selesai: string): number {
  const awal = keUtc(mulai);
  const akhir = keUtc(selesai);
  if (Number.isNaN(awal) || Number.isNaN(akhir) || akhir < awal) return 0;
  let hk = 0;
  for (let t = awal; t <= akhir; t += HARI_MS) {
    const hari = new Date(t).getUTCDay();
    if (hari !== 0 && hari !== 6) hk++;
  }
  return hk;
}

/** Rentang default satu bulan kalender. */
export function rentangBulan(bulan: number, tahun: number): { mulai: string; selesai: string } {
  const bb = String(bulan).padStart(2, "0");
  const akhir = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
  return { mulai: `${tahun}-${bb}-01`, selesai: `${tahun}-${bb}-${String(akhir).padStart(2, "0")}` };
}
