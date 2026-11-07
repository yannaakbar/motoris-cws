// Impor data awal outlet (sheet "Maping Outlet", data_outlet.csv) → public.outlet. Modul 4.14, keputusan No. 36.
//   npm run migrasi-outlet -- --uji             baca & validasi, tulis di transaksi lalu ROLLBACK, buat laporan
//   npm run migrasi-outlet -- --tulis           tulis sungguhan (SATU transaksi; gagal = rollback semua)
//   npm run migrasi-outlet -- --tulis --timpa   hapus outlet hasil impor sebelumnya (dibuat_oleh kosong) lalu tulis ulang
// Opsi: --dir=<folder CSV> (default data-migrasi). Env (.env.local): SUPABASE_DB_URL (session pooler).
// Butuh migration 0029. Hapus manual hasil impor: scripts/migrasi-outlet/hapus_outlet.sql.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import pg from "pg";
import { GalatFormat } from "../migrasi/format.ts";
import { bacaOutlet, type DataOutlet } from "./baca.ts";
import { tulisLaporan } from "./laporan.ts";
import { cariPenghalang, jumlahImporLama, pesanPenghalang, tulisOutlet, type HasilTulis } from "./tulis.ts";

const argumen = process.argv.slice(2);
const opsi = (nama: string) => argumen.find((a) => a.startsWith(`--${nama}=`))?.split("=")[1];
const uji = argumen.includes("--uji");
const tulis = argumen.includes("--tulis");
const timpa = argumen.includes("--timpa");
const dir = path.resolve(opsi("dir") ?? "data-migrasi");

async function tanya(pesan: string, jawaban: string): Promise<boolean> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const isi = await rl.question(`${pesan}\nKetik ${jawaban} untuk lanjut: `);
  rl.close();
  return isi.trim() === jawaban;
}

function klienDb(): pg.Client {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("SUPABASE_DB_URL belum ada di .env.local");
  const u = new URL(url);
  const lokal = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  u.searchParams.delete("sslmode");
  // Supabase memakai sertifikat CA sendiri; koneksi tetap terenkripsi.
  return new pg.Client({ connectionString: u.toString(), ssl: lokal ? false : { rejectUnauthorized: false } });
}

function hostDb(): string {
  try { return new URL(process.env.SUPABASE_DB_URL ?? "").hostname; } catch { return "?"; }
}

async function main(): Promise<number> {
  if (uji === tulis) {
    console.error("Pilih salah satu: --uji atau --tulis");
    return 2;
  }
  if (!fs.existsSync(dir)) {
    console.error(`Folder ${dir} tidak ada`);
    return 2;
  }
  const mode = uji ? "--uji" : "--tulis";

  let data: DataOutlet;
  try {
    data = bacaOutlet(dir);
  } catch (e) {
    console.error(e instanceof GalatFormat ? `Format tidak dikenali: ${e.message}` : `Gagal membaca CSV: ${(e as Error).message}`);
    return 1;
  }
  console.log(`Header terdeteksi (${data.file}, ${data.dibaca} baris): ${data.header.join(", ")}`);
  console.log(`Lolos validasi: ${data.outlet.length}, ditolak: ${data.ditolak.length}, tanpa koordinat: ${
    data.koordinatKosong.length + data.koordinatTidakValid.length + data.koordinatLuar.length}`);

  const db = klienDb();
  await db.connect();
  let hasil: HasilTulis | null = null;
  let galat: string | null = null;
  try {
    const cek = await db.query<{ ada: boolean }>(
      "select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'outlet' and column_name = 'dibuat_oleh') as ada");
    if (!cek.rows[0].ada) throw new Error("Kolom outlet.dibuat_oleh belum ada; jalankan migration 0029 dulu");
    const lama = await jumlahImporLama(db);
    if (lama > 0 && !timpa) {
      throw new Error(`Sudah ada ${lama} outlet hasil impor. Pakai --timpa (menghapus dan mengimpor ulang), atau jalankan scripts/migrasi-outlet/hapus_outlet.sql`);
    }
    if (lama > 0) {
      const p = await cariPenghalang(db);
      if (p.jumlah > 0) throw new Error(pesanPenghalang(p));
    }
    if (tulis && !(await tanya(
      `Akan MENULIS ${data.outlet.length} outlet ke database ${hostDb()}${
        lama > 0 ? ` dan MENGHAPUS ${lama} outlet hasil impor sebelumnya (belum ada yang diubah admin, berfoto, atau dipakai cek outlet)` : ""}.`,
      lama > 0 ? "TIMPA" : "TULIS"))) {
      console.log("Dibatalkan.");
      return 1;
    }

    await db.query("begin");
    hasil = await tulisOutlet(db, data, timpa ? lama : 0);
    if (hasil.auditBaru !== 0) throw new Error(`audit_log bertambah ${hasil.auditBaru} baris; seharusnya 0 saat impor`);
    await db.query(uji ? "rollback" : "commit");
  } catch (e) {
    galat = (e as Error).message;
    await db.query("rollback").catch(() => {});
  } finally {
    await db.end();
  }

  const file = tulisLaporan(dir, mode, data, galat ? null : hasil, galat);
  console.log(`Laporan: ${path.relative(process.cwd(), file)}`);
  if (galat) {
    console.error(`GAGAL: ${galat}`);
    return 1;
  }
  const h = hasil!;
  console.log(`Ditulis: ${h.ditulis} (berkoordinat ${h.db.berkoordinat}, nonaktif ${h.db.nonaktif}); konflik dengan database: ${h.konflikDb.length}; audit_log baru: ${h.auditBaru}`);
  if (h.dihapusTimpa) console.log(`Outlet impor lama dihapus: ${h.dihapusTimpa}`);
  console.log(uji ? "Mode --uji: semua perubahan di-ROLLBACK." : "Selesai. Cek /admin/outlet.");
  return 0;
}

main().then((kode) => process.exit(kode), (e) => {
  console.error(`GAGAL: ${(e as Error).message}`);
  process.exit(1);
});
