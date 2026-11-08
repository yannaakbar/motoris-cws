import { formatRupiah, formatTanggal } from "@/lib/format";
import type { AksiAudit, NilaiJson } from "@/lib/validasi/sesi-audit";

/** Tabel yang dicatat audit_log (trigger catat_audit + paksa logout 0031), urut tampilan filter. */
export const LABEL_TABEL: Record<string, string> = {
  profiles: "Karyawan",
  produk: "Produk",
  produk_harga: "Harga produk",
  target_kpi: "Target KPI",
  realisasi_kpi: "Realisasi KPI (override)",
  aturan_insentif: "Aturan insentif",
  insentif: "Insentif",
  parameter_gaji: "Parameter gaji",
  periode_gaji: "Periode gaji",
  slip_gaji: "Slip gaji",
  setting_umum: "Setting umum",
  rekap_harian: "Rekap harian",
  rekap_harian_item: "Item rekap harian",
  stok_mutasi: "Mutasi stok",
  bon_stok_harian: "Bon stok harian",
  kunci_rekap: "Kunci rekap",
  cetak_setoran: "Cetak setoran",
  outlet: "Outlet",
  cek_outlet: "Cek outlet",
  cek_outlet_item: "Item cek outlet",
  sesi_aktif: "Sesi (paksa logout)",
};

export function labelTabel(tabel: string): string {
  return LABEL_TABEL[tabel] ?? tabel;
}

export const LABEL_AKSI: Record<AksiAudit, string> = {
  INSERT: "Tambah",
  UPDATE: "Ubah",
  DELETE: "Hapus",
};

/** Kolom bernilai Rupiah per tabel (bigint di skema). */
const KOLOM_UANG: Record<string, ReadonlySet<string>> = {
  produk_harga: new Set(["harga"]),
  rekap_harian_item: new Set(["harga"]),
  rekap_harian: new Set(["tunai_gonusa", "transfer", "biaya"]),
  aturan_insentif: new Set(["nominal"]),
  insentif: new Set([
    "insentif_ec_p1",
    "insentif_ec_p2",
    "insentif_ec_gdp",
    "insentif_omset",
    "insentif_call",
    "insentif_kopi",
    "insentif_hk",
    "total",
  ]),
  parameter_gaji: new Set([
    "gaji_pokok_harian",
    "uang_bensin_harian",
    "uang_makan_harian",
    "tunjangan_tetap",
    "dasar_upah_bpjs",
    "jaminan",
    "biaya_transfer_non_bca",
  ]),
  slip_gaji: new Set([
    "gaji_pokok",
    "uang_bensin",
    "uang_makan",
    "tunjangan_tetap",
    "insentif",
    "total_penerimaan",
    "pph21",
    "bpjs_tk",
    "bpjs_kes",
    "jaminan",
    "biaya_transfer",
    "total_potongan",
    "diterima",
    "total",
  ]),
  cetak_setoran: new Set([
    "uang_logam",
    "sub_total",
    "total_transfer",
    "net_setoran",
    "total_biaya",
    "jumlah_fisik",
    "uang_kertas",
    "total_pecahan",
    "selisih_pecahan",
  ]),
};

export function kolomUang(tabel: string, kolom: string): boolean {
  return KOLOM_UANG[tabel]?.has(kolom) ?? false;
}

/** "kedaluwarsa_pada" → "Kedaluwarsa pada" */
export function labelKolom(kolom: string): string {
  const s = kolom.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const fmtWaktu = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

/** Waktu (timestamptz) → "8 Nov 2026, 14.05" WIB. */
export function formatWaktuWib(iso: string): string {
  return `${fmtWaktu.format(new Date(iso))} WIB`;
}

const RE_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const RE_WAKTU = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nilai kolom audit → teks tampilan: Rp untuk uang, tanggal/waktu WIB, uuid → nama bila dikenal. */
export function formatNilaiAudit(
  tabel: string,
  kolom: string,
  nilai: NilaiJson | undefined,
  namaRef: Record<string, string>,
): string {
  if (nilai === undefined || nilai === null) return "—";
  if (typeof nilai === "boolean") return nilai ? "Ya" : "Tidak";
  if (typeof nilai === "number") {
    if (kolomUang(tabel, kolom)) return formatRupiah(nilai);
    return kolom === "tahun" ? String(nilai) : nilai.toLocaleString("id-ID");
  }
  if (typeof nilai === "string") {
    if (nilai === "") return "(kosong)";
    if (RE_UUID.test(nilai) && namaRef[nilai]) return namaRef[nilai];
    if (RE_TANGGAL.test(nilai)) return formatTanggal(nilai);
    if (RE_WAKTU.test(nilai) && !Number.isNaN(Date.parse(nilai))) return formatWaktuWib(nilai);
    return nilai;
  }
  return JSON.stringify(nilai);
}
