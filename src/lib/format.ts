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

export const NAMA_BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

/** (3, 2026) → "Maret 2026" */
export function formatPeriode(bulan: number, tahun: number): string {
  return `${NAMA_BULAN[bulan - 1] ?? bulan} ${tahun}`;
}

const formatBulatId = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** Target KPI (selalu bilangan bulat): 1200 → "1.200" */
export function formatBulat(nilai: number | null | undefined): string {
  return nilai == null ? "—" : formatBulatId.format(nilai);
}

const formatJamJakarta = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" });

/** Jam WIB "hh:mm" (mis. indikator "Diperbarui 14:05"). */
export function formatJam(waktu: Date = new Date()): string {
  return formatJamJakarta.format(waktu).replace(".", ":");
}

/** "2026-11-07" → true bila Sabtu/Minggu. */
export function hariLibur(tanggal: string): boolean {
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  return hari === 0 || hari === 6;
}

/** Tanggal hari ini zona Asia/Jakarta, format YYYY-MM-DD. Panggil di server agar seragam. */
export function hariIniJakarta(): string {
  return formatTglJakarta.format(new Date());
}

/** "2026-10-30" → "30 Oktober 2026" (kop cetak). */
export function formatTanggalPanjang(tanggal: string): string {
  const [t, b, h] = tanggal.split("-").map(Number);
  return `${h} ${NAMA_BULAN[b - 1]} ${t}`;
}
