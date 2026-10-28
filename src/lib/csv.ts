// CSV sederhana tanpa dependensi: pemisah koma atau titik koma (Excel Indonesia), kutip ganda, BOM UTF-8.

/** Teks CSV → baris sel. Pemisah ditebak dari baris pertama. Baris kosong dibuang. */
export function bacaCsv(teks: string): string[][] {
  const isi = teks.replace(/^﻿/, "");
  const barisPertama = isi.split(/\r?\n/, 1)[0] ?? "";
  const pemisah = (barisPertama.match(/;/g)?.length ?? 0) > (barisPertama.match(/,/g)?.length ?? 0) ? ";" : ",";

  const hasil: string[][] = [];
  let baris: string[] = [];
  let sel = "";
  let dalamKutip = false;

  for (let i = 0; i < isi.length; i++) {
    const c = isi[i];
    if (dalamKutip) {
      if (c === '"' && isi[i + 1] === '"') {
        sel += '"';
        i++;
      } else if (c === '"') {
        dalamKutip = false;
      } else {
        sel += c;
      }
    } else if (c === '"') {
      dalamKutip = true;
    } else if (c === pemisah) {
      baris.push(sel);
      sel = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && isi[i + 1] === "\n") i++;
      baris.push(sel);
      hasil.push(baris);
      baris = [];
      sel = "";
    } else {
      sel += c;
    }
  }
  baris.push(sel);
  hasil.push(baris);

  return hasil.map((b) => b.map((s) => s.trim())).filter((b) => b.some((s) => s !== ""));
}

/** Baris sel → teks CSV (pemisah koma, kutip bila perlu). */
export function tulisCsv(baris: (string | number)[][]): string {
  const sel = (v: string | number) => {
    const s = String(v);
    return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return baris.map((b) => b.map(sel).join(",")).join("\r\n") + "\r\n";
}

/** Unduh teks sebagai file di browser. */
export function unduhTeks(namaFile: string, isi: string, tipe = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob(["﻿", isi], { type: tipe }));
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  a.click();
  URL.revokeObjectURL(url);
}
