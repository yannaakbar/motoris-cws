// Migrasi data v1.3 (Google Sheets CSV) → Supabase. PRD §7, Langkah 16.
//   npm run migrasi -- --uji              baca & validasi, tulis di transaksi lalu ROLLBACK, buat laporan
//   npm run migrasi -- --tulis            tulis sungguhan (SATU transaksi; gagal = rollback semua)
//   npm run migrasi -- --tulis --timpa    hapus hasil migrasi sebelumnya lalu tulis ulang
// Opsi: --dir=<folder CSV> (default data-migrasi), --hari-ini=YYYY-MM-DD (default hari ini WIB).
// Env (.env.local): SUPABASE_DB_URL (session pooler), NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY (--tulis).
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { buatAkun, hapusAkun, simpanPassword, type HasilAkun, type RencanaAkun } from "./akun.ts";
import { bacaSemua, type DataSheet } from "./baca.ts";
import { GalatFormat, labelPeriode } from "./format.ts";
import { kumpulkanBanding, tulisLaporan, type Banding } from "./laporan.ts";
import { susunRencana, type Rencana } from "./rencana.ts";
import { siapkanSesi, tulisSemua, type HasilTulis } from "./tulis.ts";

pg.types.setTypeParser(1082, (v) => v); // date → "YYYY-MM-DD"
pg.types.setTypeParser(20, (v) => Number(v)); // bigint (nilai migrasi jauh di bawah 2^53)
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric

const argumen = process.argv.slice(2);
const opsi = (nama: string) => argumen.find((a) => a.startsWith(`--${nama}=`))?.split("=")[1];
const uji = argumen.includes("--uji");
const tulis = argumen.includes("--tulis");
const timpa = argumen.includes("--timpa");
const dir = path.resolve(opsi("dir") ?? "data-migrasi");
const hariIni = opsi("hari-ini") ?? new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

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

  let data: DataSheet;
  try {
    data = bacaSemua(dir);
  } catch (e) {
    console.error(e instanceof GalatFormat ? `Format tidak dikenali: ${e.message}` : `Gagal membaca CSV: ${(e as Error).message}`);
    return 1;
  }
  console.log("Header terdeteksi:");
  for (const [k, f] of Object.entries(data.file)) {
    console.log(`  ${f} (${data.dibaca[k as keyof DataSheet["dibaca"]]} baris): ${data.header[k as keyof DataSheet["header"]].join(", ")}`);
  }

  const db = klienDb();
  await db.connect();
  let rencana: Rencana | null = null;
  let hasil: HasilTulis | null = null;
  let banding: Banding | null = null;
  let akun: HasilAkun[] = [];
  let galat: string | null = null;
  try {
    const cek = await db.query<{ ada: boolean }>("select to_regclass('public.migrasi_baris') is not null as ada");
    if (!cek.rows[0].ada) throw new Error("Tabel public.migrasi_baris belum ada; jalankan migration 0023 dulu");
    const n = Number((await db.query("select count(*) as n from public.migrasi_baris")).rows[0].n);
    if (n > 0 && !timpa) {
      throw new Error(`Data migrasi sudah ada (${n} baris di migrasi_baris). Pakai --timpa, atau jalankan scripts/migrasi/hapus_migrasi.sql`);
    }
    if (tulis && !(await tanya(`Akan MENULIS ke database ${hostDb()}${n > 0 ? ` dan MENGHAPUS ${n} baris hasil migrasi sebelumnya` : ""}.`, n > 0 ? "TIMPA" : "TULIS"))) {
      console.log("Dibatalkan.");
      return 1;
    }

    await db.query("begin");
    if (n > 0) {
      const adminId = (await db.query<{ id: string }>("select id from public.profiles where role = 'admin' and status = 'aktif' order by dibuat_pada limit 1")).rows[0]?.id;
      await siapkanSesi(db, adminId, "hapus");
      const sql = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "hapus_migrasi.sql"), "utf8")
        .split(/\r?\n/).filter((l) => !/^\s*(begin|commit);\s*$/i.test(l)).join("\n");
      await db.query(sql);
      console.log(`Hasil migrasi sebelumnya dihapus (${n} baris tercatat).`);
    }

    rencana = await susunRencana(db, data, hariIni);
    if (tulis && rencana.penghalang.length > 0) {
      throw new Error(`Ada ${rencana.penghalang.length} penghalang (lihat laporan); tidak ada yang ditulis`);
    }
    await siapkanSesi(db, rencana.adminId, "impor");

    // Akun: --uji memakai baris auth.users sementara (ikut di-ROLLBACK); --tulis membuat akun lewat Admin API.
    const userId = new Map<string, string>();
    const rencanaAkun: RencanaAkun[] = rencana.karyawan.map((k) => ({
      id_karyawan: k.id_karyawan, nama: k.nama, email: k.email, diblokir: k.pengganti || k.status === "nonaktif",
    }));
    if (uji) {
      for (const k of rencana.karyawan) {
        if (k.user_id_ada) { userId.set(k.id_karyawan, k.user_id_ada); continue; }
        try {
          const r = await db.query<{ id: string }>(
            "insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), $1, '{}'::jsonb) returning id", [k.email]);
          userId.set(k.id_karyawan, r.rows[0].id);
        } catch (e) {
          throw new Error(`Mode --uji tidak bisa membuat akun sementara di auth.users (${(e as Error).message})`);
        }
      }
    } else {
      akun = await buatAkun(rencanaAkun, new Map(rencana.karyawan.filter((k) => k.user_id_ada).map((k) => [k.email, k.user_id_ada!])));
      for (const a of akun) userId.set(a.id_karyawan, a.user_id);
    }

    hasil = await tulisSemua(db, rencana, userId, data.realisasi);
    banding = await kumpulkanBanding(db, data, rencana, hasil, userId);
    await db.query(uji ? "rollback" : "commit");
  } catch (e) {
    galat = (e as Error).message;
    await db.query("rollback").catch(() => {});
    if (akun.some((a) => a.baru)) {
      const gagal = await hapusAkun(akun.filter((a) => a.baru).map((a) => a.user_id));
      console.error(gagal.length
        ? `PERHATIAN: ${gagal.length} akun baru gagal dihapus; akan dipakai ulang saat dijalankan lagi.`
        : "Akun yang baru dibuat sudah dihapus lagi.");
    }
  } finally {
    await db.end();
  }

  if (rencana) {
    const file = tulisLaporan(dir, mode, data, rencana, galat ? null : hasil, galat ? null : banding, galat);
    console.log(`Laporan: ${path.relative(process.cwd(), file)}`);
  }
  if (galat) {
    console.error(`GAGAL: ${galat}`);
    return 1;
  }
  if (rencana?.penghalang.length) console.log(`Penghalang --tulis: ${rencana.penghalang.length} (lihat laporan bagian atas).`);
  console.log(`Audit_log yang tercipta: ${hasil!.auditBaru}`);
  console.log("Jumlah per tabel:");
  for (const [t, n] of Object.entries(hasil!.jumlah)) console.log(`  ${t}: ${n}`);
  if (uji) {
    console.log("Mode --uji: semua perubahan di-ROLLBACK.");
  } else {
    const fp = simpanPassword(dir, akun, rencana!.karyawan.map((k) => ({ id_karyawan: k.id_karyawan, nama: k.nama, email: k.email, diblokir: false })));
    console.log(fp ? `Password sementara: ${path.relative(process.cwd(), fp)} (lokal saja, jangan dibagikan lewat chat/email terbuka).` : "Tidak ada akun baru dengan password.");
    const pt = rencana!.periodeTerbaru;
    console.log("Pengingat:");
    console.log(`  - Insentif ${labelPeriode(pt.bulan, pt.tahun)} belum ada: generate di menu Insentif setelah periode ${labelPeriode(pt.bulan, pt.tahun)} selesai.`);
    console.log(`  - Slip gaji ${labelPeriode(pt.bulan, pt.tahun)} belum ada: buat manual di menu Slip Gaji (insentif arsip periode sebelumnya ikut otomatis).`);
  }
  return 0;
}

main().then((kode) => process.exit(kode), (e) => {
  console.error(`GAGAL: ${(e as Error).message}`);
  process.exit(1);
});
