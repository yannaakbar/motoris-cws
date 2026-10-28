const formatRp = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const formatTgl = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatTglJakarta = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });

/** 22900 → "Rp 22.900" */
export function formatRupiah(nilai: number | null | undefined): string {
  return nilai == null ? "—" : formatRp.format(nilai).replace(/ /g, " ");
}

/** "2026-10-28" → "28 Okt 2026" (tanggal kolom `date`, tanpa geser zona). */
export function formatTanggal(tanggal: string | null | undefined): string {
  return tanggal ? formatTgl.format(new Date(`${tanggal}T00:00:00Z`)) : "—";
}

/** Tanggal hari ini zona Asia/Jakarta, format YYYY-MM-DD. Panggil di server agar seragam. */
export function hariIniJakarta(): string {
  return formatTglJakarta.format(new Date());
}
