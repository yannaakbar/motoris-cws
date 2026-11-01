// Membaca CSV ekspor sheet. Header dikenali dari NAMA kolom di baris pertama (temuan #3: bukan indeks tetap).
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";

export type Baris = {
  /** Nomor baris di file (header = 1). */
  baris: number;
  /** Nilai sel berdasarkan nama kolom ternormalisasi; kolom tidak ada → "". */
  ambil: (kolom: string) => string;
};

export type Sheet = {
  nama: string;
  file: string;
  header: string[];
  baris: Baris[];
  punya: (kolom: string) => boolean;
};

/** Normalisasi nama kolom: trim, huruf kecil, spasi → _. Kolom "<" (ekspor rusak) = "id". */
export function normalKolom(h: string): string {
  const s = h.replace(/^﻿/, "").trim().toLowerCase().replace(/\s+/g, "_");
  return s === "<" ? "id" : s;
}

/** Cari file CSV untuk sheet: "Karyawan.csv" atau "<apa saja> - Karyawan.csv". */
export function cariFile(dir: string, nama: string): string {
  const cocok = fs.readdirSync(dir).filter((f) => {
    if (!f.toLowerCase().endsWith(".csv")) return false;
    const dasar = f.slice(0, -4).trim().toLowerCase();
    const n = nama.toLowerCase();
    return dasar === n || dasar.endsWith(" - " + n) || dasar.endsWith("-" + n);
  });
  if (cocok.length === 0) throw new Error(`File CSV sheet "${nama}" tidak ditemukan di ${dir}`);
  if (cocok.length > 1) throw new Error(`Lebih dari satu file untuk sheet "${nama}": ${cocok.join(", ")}`);
  return path.join(dir, cocok[0]);
}

export function bacaSheet(dir: string, nama: string, kolomWajib: string[]): Sheet {
  const file = cariFile(dir, nama);
  const isi = fs.readFileSync(file, "utf8");
  const rows = parse(isi, { bom: true, relax_column_count: true, skip_empty_lines: false }) as string[][];
  if (rows.length === 0) throw new Error(`${path.basename(file)} kosong`);
  const headerAsli = rows[0];
  const header = headerAsli.map(normalKolom);
  const indeks = new Map<string, number>();
  header.forEach((h, i) => {
    if (h === "") return; // kolom kosong (sisa format sheet) diabaikan
    if (indeks.has(h)) throw new Error(`${path.basename(file)}: kolom "${headerAsli[i]}" muncul dua kali`);
    indeks.set(h, i);
  });
  const hilang = kolomWajib.filter((k) => !indeks.has(k));
  if (hilang.length > 0) {
    throw new Error(
      `${path.basename(file)}: kolom ${hilang.map((k) => `"${k}"`).join(", ")} tidak ditemukan. ` +
        `Header terdeteksi: ${header.filter(Boolean).join(", ")}`,
    );
  }
  const baris: Baris[] = [];
  rows.slice(1).forEach((r, i) => {
    if (r.every((c) => c.trim() === "")) return;
    baris.push({
      baris: i + 2,
      ambil: (k) => {
        const j = indeks.get(k);
        return j === undefined ? "" : (r[j] ?? "").trim();
      },
    });
  });
  return {
    nama,
    file: path.basename(file),
    header: header.filter(Boolean),
    baris,
    punya: (k) => indeks.has(k),
  };
}

/** Tulis CSV sederhana (koma, kutip ganda bila perlu). */
export function tulisCsv(file: string, header: string[], rows: (string | number | null)[][]): void {
  const sel = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const isi = [header, ...rows].map((r) => r.map(sel).join(",")).join("\n") + "\n";
  fs.writeFileSync(file, "﻿" + isi, "utf8");
}
