// Laporan impor outlet: data-migrasi/laporan_outlet.md (lokal, di-.gitignore).
import fs from "node:fs";
import path from "node:path";
import type { Catatan, DataOutlet } from "./baca.ts";
import type { HasilTulis } from "./tulis.ts";

const n = (x: number) => x.toLocaleString("id-ID");
const sel = (s: string | number | undefined) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function tabel(judul: string, kolom: string[], baris: (string | number | undefined)[][], kosong = "Tidak ada."): string[] {
  const out = [`## ${judul}`, ""];
  if (baris.length === 0) return [...out, kosong, ""];
  out.push(`| ${kolom.join(" | ")} |`, `| ${kolom.map(() => "---").join(" | ")} |`);
  for (const b of baris) out.push(`| ${b.map(sel).join(" | ")} |`);
  return [...out, ""];
}

const catatan = (c: Catatan) => [c.baris, c.kode, c.nama, c.nilai, c.ket ?? ""];

export function tulisLaporan(dir: string, mode: string, dCsv: DataOutlet, h: HasilTulis | null, galat: string | null): string {
  // Baris yang bentrok dengan database tidak ikut dihitung di daftar lain (tidak diimpor).
  const bentrok = new Set(h?.konflikDb.map((c) => c.baris) ?? []);
  const saring = <T extends { baris: number }>(xs: T[]) => xs.filter((x) => !bentrok.has(x.baris));
  const d: DataOutlet = {
    ...dCsv,
    outlet: saring(dCsv.outlet), koordinatKosong: saring(dCsv.koordinatKosong), koordinatTidakValid: saring(dCsv.koordinatTidakValid),
    koordinatLuar: saring(dCsv.koordinatLuar), idBaru: saring(dCsv.idBaru), waktuTidakValid: saring(dCsv.waktuTidakValid),
    fotoLama: saring(dCsv.fotoLama),
  };
  const waktu = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  const tanpaKoordinat = d.koordinatKosong.length + d.koordinatTidakValid.length + d.koordinatLuar.length;
  const ditolak = [...d.ditolak, ...(h?.konflikDb ?? [])];
  const L: string[] = [
    `# Laporan impor outlet (${mode})`, "",
    `Dibuat ${waktu} WIB dari \`${d.file}\`.`, "",
  ];
  if (galat) L.push(`> **GAGAL:** ${galat}. Tidak ada yang ditulis.`, "");
  else if (mode === "--uji") L.push("> Mode --uji: semua perubahan di-ROLLBACK.", "");

  L.push(`Header terdeteksi: ${d.header.join(", ")}`, "");
  L.push("## Ringkasan", "", "| Hal | Jumlah |", "| --- | ---: |",
    `| Baris dibaca | ${n(d.dibaca)} |`,
    `| Lolos validasi CSV | ${n(dCsv.outlet.length)} |`,
    `| Ditolak | ${n(ditolak.length)} |`,
    `| Ditulis ke database | ${h ? n(h.ditulis) : "-"} |`,
    `| Tanpa koordinat (tetap diimpor) | ${n(tanpaKoordinat)} |`,
    `| — kosong | ${n(d.koordinatKosong.length)} |`,
    `| — tidak bisa dibaca | ${n(d.koordinatTidakValid.length)} |`,
    `| — di luar Indonesia | ${n(d.koordinatLuar.length)} |`,
    `| Status nonaktif | ${n(d.outlet.filter((o) => o.status === "nonaktif").length)} |`,
    `| id diganti uuid baru | ${n(d.idBaru.length)} |`,
    `| updated_at tidak bisa dibaca (diisi waktu impor) | ${n(d.waktuTidakValid.length)} |`,
    `| Foto lama (tidak dipindah) | ${n(d.fotoLama.length)} |`, "");
  if (h) {
    L.push("## Database setelah impor", "", "| Hal | Jumlah |", "| --- | ---: |",
      `| Outlet hasil impor (dibuat_oleh kosong) | ${n(h.db.impor)} |`,
      `| — berkoordinat | ${n(h.db.berkoordinat)} |`,
      `| — nonaktif | ${n(h.db.nonaktif)} |`,
      `| Semua outlet | ${n(h.db.total)} |`,
      `| Outlet impor lama dihapus (--timpa) | ${n(h.dihapusTimpa)} |`,
      `| audit_log baru (harus 0) | ${n(h.auditBaru)} |`, "");
  }

  L.push(...tabel("Ditolak", ["Baris", "Kode", "Nama", "Nilai", "Alasan"], ditolak.map((c) => [c.baris, c.kode, c.nama, c.nilai, c.alasan])));
  L.push(...tabel("Koordinat kosong", ["Baris", "Kode", "Nama", "Nilai", "Ket"], d.koordinatKosong.map(catatan)));
  L.push(...tabel("Koordinat tidak bisa dibaca", ["Baris", "Kode", "Nama", "Nilai", "Ket"], d.koordinatTidakValid.map(catatan)));
  L.push(...tabel("Koordinat di luar Indonesia", ["Baris", "Kode", "Nama", "Nilai", "Ket"], d.koordinatLuar.map(catatan)));
  L.push(...tabel("id lama diganti uuid baru", ["Baris", "Kode", "Nama", "id lama", "Sebab", "id baru"],
    d.idBaru.map((c) => [c.baris, c.kode, c.nama, c.nilai, c.ket, c.id_baru])));
  L.push(...tabel("updated_at tidak bisa dibaca", ["Baris", "Kode", "Nama", "Nilai", "Ket"], d.waktuTidakValid.map(catatan)));
  L.push(...tabel("Foto lama (Google Drive, tidak dipindah ke R2)", ["Baris", "Kode", "Nama", "foto_url | foto_file_id", "Ket"], d.fotoLama.map(catatan)));
  L.push(...tabel("updated_by di sheet (tidak dicocokkan ke profil)", ["Nama", "Baris"],
    [...d.diubahOleh.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, n(v)])));

  const zona = new Map<string, { total: number; sektor: Set<string>; tanpaKoordinat: number }>();
  for (const o of d.outlet) {
    const z = zona.get(o.zona ?? "(kosong)") ?? { total: 0, sektor: new Set(), tanpaKoordinat: 0 };
    z.total++;
    z.sektor.add(o.sektor ?? "(kosong)");
    if (o.lat === null) z.tanpaKoordinat++;
    zona.set(o.zona ?? "(kosong)", z);
  }
  L.push(...tabel(`Zona (${zona.size})`, ["Zona", "Outlet", "Sektor", "Tanpa koordinat"],
    [...zona.entries()].sort((a, b) => a[0].localeCompare(b[0], "id"))
      .map(([k, v]) => [k, n(v.total), [...v.sektor].sort().join(", "), n(v.tanpaKoordinat)])));
  const sektor = new Map<string, number>();
  for (const o of d.outlet) sektor.set(o.sektor ?? "(kosong)", (sektor.get(o.sektor ?? "(kosong)") ?? 0) + 1);
  L.push(...tabel(`Sektor (${sektor.size})`, ["Sektor", "Outlet"],
    [...sektor.entries()].sort((a, b) => a[0].localeCompare(b[0], "id")).map(([k, v]) => [k, n(v)])));

  const file = path.join(dir, "laporan_outlet.md");
  fs.writeFileSync(file, L.join("\n"), "utf8");
  return file;
}
