// Parser nilai sel CSV ekspor Google Sheets (locale Indonesia).
// Format angka ditentukan JENIS kolom, bukan ditebak dari isinya:
//   rupiah    → bilangan bulat (boleh negatif), titik = pemisah ribuan ("2.786.225" = 2786225); koma/pecahan → galat
//   bulat     → seperti rupiah tetapi ≥ 0 (EC, QTY, Call, HK, target)
//   realisasi → boleh koma desimal ("298,94" = 298.94); titik = pemisah ribuan
// Sel kosong = 0.

export class GalatFormat extends Error {
  constructor(file: string, baris: number, kolom: string, pesan: string) {
    super(`${file}:${baris}:${kolom} — ${pesan}`);
    this.name = "GalatFormat";
  }
}

export type Lokasi = { file: string; baris: number; kolom: string };

const galat = (l: Lokasi, pesan: string) => new GalatFormat(l.file, l.baris, l.kolom, pesan);

function bersihAngka(s: string): string {
  return s.replace(/\s/g, "").replace(/^Rp/i, "");
}

const POLA_BULAT = /^(\d{1,3}(\.\d{3})+|\d+)$/;

/** Rupiah / bilangan bulat ≥ 0. */
export function bulat(nilai: string, l: Lokasi): number {
  const s = bersihAngka(nilai ?? "");
  if (s === "" || s === "-") return 0;
  if (s.startsWith("-")) throw galat(l, `angka negatif tidak diterima ("${nilai}")`);
  if (s.includes(",")) throw galat(l, `bilangan bulat berpecahan / koma tidak diterima ("${nilai}")`);
  if (!POLA_BULAT.test(s)) throw galat(l, `format angka tidak dikenali ("${nilai}")`);
  const n = Number(s.replace(/\./g, ""));
  if (!Number.isSafeInteger(n)) throw galat(l, `angka terlalu besar ("${nilai}")`);
  return n;
}

/** Rupiah: bilangan bulat, boleh negatif (mis. pengembalian jaminan di slip). */
export function rupiah(nilai: string, l: Lokasi): number {
  const s = bersihAngka(nilai ?? "");
  return s.startsWith("-") && s !== "-" ? -bulat(s.slice(1), l) : bulat(s, l);
}

/** Realisasi: koma desimal boleh. */
export function realisasi(nilai: string, l: Lokasi): number {
  const s = bersihAngka(nilai ?? "");
  if (s === "" || s === "-") return 0;
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/.exec(s);
  if (!m) throw galat(l, `format angka realisasi tidak dikenali ("${nilai}")`);
  return Number(m[1].replace(/\./g, "") + (m[2] ? "." + m[2] : ""));
}

const BULAN_ID = [
  "januari", "februari", "maret", "april", "mei", "juni",
  "juli", "agustus", "september", "oktober", "november", "desember",
];
const BULAN_SINGKAT: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7,
  aug: 8, agu: 8, agt: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12,
};

/** Nama bulan Indonesia ("Oktober") atau angka 1–12. */
export function bulan(nilai: string, l: Lokasi): number {
  const s = (nilai ?? "").trim().toLowerCase();
  const i = BULAN_ID.indexOf(s);
  if (i >= 0) return i + 1;
  if (/^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= 12) return Number(s);
  throw galat(l, `nama bulan tidak dikenali ("${nilai}")`);
}

export function tahun(nilai: string, l: Lokasi): number {
  const s = (nilai ?? "").trim();
  if (!/^\d{4}$/.test(s) || Number(s) < 2020 || Number(s) > 2100) throw galat(l, `tahun tidak valid ("${nilai}")`);
  return Number(s);
}

function isoValid(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Tanggal → "YYYY-MM-DD". Format: ISO, dd/mm/yyyy [jam], d-Mon-yy / d-Mon-yyyy. */
export function tanggal(nilai: string, l: Lokasi): string {
  const s = (nilai ?? "").trim();
  let m: RegExpExecArray | null;
  let hasil: string | null = null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(s))) {
    hasil = isoValid(+m[1], +m[2], +m[3]);
  } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s))) {
    hasil = isoValid(+m[3], +m[2], +m[1]);
  } else if ((m = /^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ](\d{2}|\d{4})$/.exec(s))) {
    const bln = BULAN_SINGKAT[m[2].toLowerCase()];
    const th = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (bln) hasil = isoValid(th, bln, +m[1]);
  }
  if (!hasil) throw galat(l, `format tanggal tidak dikenali ("${nilai}")`);
  return hasil;
}

/** Senin = 1 … Minggu = 7 (tanggal ISO, tanpa zona waktu). */
export function hariIso(iso: string): number {
  const d = new Date(iso + "T00:00:00Z").getUTCDay();
  return d === 0 ? 7 : d;
}

/** Pembulatan No. 18: bilangan bulat terdekat, setengah ke atas. */
export function bulatSetengahAtas(n: number): number {
  return Math.floor(n + 0.5 + 1e-9);
}

export function samarkanEmail(email: string | null): string {
  if (!email) return "-";
  const [nama, domain] = email.split("@");
  if (!domain) return "***";
  return `${nama.slice(0, 2)}***@${domain}`;
}

/** Tampilkan awal & akhir saja, panjang tetap terlihat. */
export function samarkanDigit(s: string | null, awal: number, akhir: number): string {
  if (!s) return "-";
  if (s.length <= awal + akhir) return s;
  return s.slice(0, awal) + "*".repeat(s.length - awal - akhir) + s.slice(s.length - akhir);
}

export const LABEL_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
export const labelPeriode = (b: number, t: number) => `${LABEL_BULAN[b - 1]} ${t}`;
