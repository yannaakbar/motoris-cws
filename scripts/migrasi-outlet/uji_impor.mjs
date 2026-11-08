// Uji skrip impor outlet terhadap PGlite (Postgres 17) dengan migration 0001–terbaru.
// Butuh data-migrasi/data_outlet.csv (13.822 baris asli) dan PGlite sementara (bukan dependency proyek):
//   npm i --no-save @electric-sql/pglite@0.3.15 && node scripts/migrasi-outlet/uji_impor.mjs
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const akar = join(repo, "supabase");
const db = await PGlite.create({ extensions: { pg_trgm } });

await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator noinherit login;
create publication supabase_realtime;
create schema extensions; create schema auth; create schema storage;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}',
  banned_until timestamptz, created_at timestamptz default now(), updated_at timestamptz default now(), last_sign_in_at timestamptz
);
create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade, created_at timestamptz default now());
create table auth.refresh_tokens (id bigserial primary key, token text, user_id text, session_id uuid references auth.sessions (id) on delete cascade);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant all on all tables in schema storage to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
`);
for (const f of readdirSync(join(akar, "migrations")).sort()) await db.exec(readFileSync(join(akar, "migrations", f), "utf8"));
const { bacaOutlet } = await import(new URL("./baca.ts", import.meta.url).href);
const { tulisOutlet, jumlahImporLama, cariPenghalang } = await import(new URL("./tulis.ts", import.meta.url).href);
const { tulisLaporan } = await import(new URL("./laporan.ts", import.meta.url).href);
const { mkdirSync, rmSync } = await import("node:fs");
const k = { query: async (s, p) => { const r = await db.query(s, p); return { rows: r.rows, rowCount: r.affectedRows }; } };
const cek = (c, m) => { if (!c) { console.error("GAGAL:", m); process.exit(1); } console.log("OK ", m); };

// 1. Data asli
const d = bacaOutlet(join(repo, "data-migrasi"));
cek(d.outlet.length === 13822 && d.koordinatTidakValid.length === 2 && d.ditolak.length === 0, "CSV asli: 13822 lolos, 2 koordinat tidak valid");
await db.exec("begin");
let t0 = Date.now();
const h = await tulisOutlet(k, d, 0);
await db.exec("commit");
console.log("   waktu tulis", Date.now() - t0, "ms");
cek(h.ditulis === 13822 && h.db.berkoordinat === 13820 && h.auditBaru === 0, "13822 ditulis, 13820 berkoordinat, audit 0");
const w = (await db.query("select diubah_pada, dibuat_oleh, diubah_oleh, status from public.outlet where kode_outlet='31400001'")).rows[0];
cek(w.dibuat_oleh === null && w.diubah_oleh === null && w.status === 'aktif', "dibuat_oleh/diubah_oleh null");
const u = (await db.query("select count(*)::int n from public.outlet where diubah_pada = '2026-08-26T05:52:10.606Z'")).rows[0].n;
cek(u === 1, "updated_at sheet dipertahankan");
cek(await jumlahImporLama(k) === 13822, "jumlahImporLama terdeteksi");

// 1b. Penghalang --timpa & hapus_outlet.sql
const adm = "00000000-0000-0000-0000-0000000000a1";
await db.exec(`insert into auth.users (id, email) values ('${adm}', 'adm@cws.test') on conflict do nothing;
insert into public.profiles (id, id_karyawan, nama, email, role) values ('${adm}', 'ADM1', 'Admin', 'adm@cws.test', 'admin') on conflict do nothing;`);
const idDari = async (kode) => (await db.query("select id from public.outlet where kode_outlet = $1", [kode])).rows[0].id;
const jml = async () => (await db.query("select count(*)::int n from public.outlet")).rows[0].n;
const pulihkan = async () => db.exec(`begin; select set_config('app.migrasi','impor',true);
  update public.outlet set diubah_oleh = null, foto_path = null where dibuat_oleh is null and (diubah_oleh is not null or foto_path is not null);
  delete from public.cek_outlet; commit;`);
const sentuh = {
  "diubah admin": async (id) => db.exec(`begin; select set_config('request.jwt.claim.sub','${adm}',true); set local role authenticated;
    select public.simpan_outlet('${id}', '{"nama_outlet":"Merri edit","kode_outlet":"31400010","lat":"-6.97","lng":"108.57"}'::jsonb); commit;`),
  "punya foto": async (id) => db.exec(`begin; select set_config('app.migrasi','impor',true);
    update public.outlet set foto_path = 'outlet/${id}/0b0c0d0e-0000-4000-8000-000000000001.jpg' where id = '${id}'; commit;`),
  "dipakai cek outlet": async (id) => db.exec(`with c as (insert into public.cek_outlet (nama, tanggal_rencana, dibuat_oleh) values ('Cek uji', '2026-11-07', '${adm}') returning id)
    insert into public.cek_outlet_item (cek_outlet_id, outlet_id) select c.id, '${id}' from c;`),
};
for (const [sebab, fn] of Object.entries(sentuh)) {
  const id = await idDari("31400010");
  await fn(id);
  const p = await cariPenghalang(k);
  cek(p.jumlah === 1 && p.contoh[0].kode === "31400010" && p.contoh[0].sebab === sebab, `penghalang terdeteksi: ${sebab}`);
  await db.exec("begin");
  try { await tulisOutlet(k, d, 13822); cek(false, "timpa harus ditolak"); }
  catch (e) { cek(/^Ditolak, tidak ada yang dihapus: 1 outlet hasil impor/.test(e.message) && e.message.includes(`31400010`) && e.message.includes(sebab), `--timpa ditolak (${sebab})`); }
  await db.exec("rollback");
  try { await db.exec(readFileSync(new URL("./hapus_outlet.sql", import.meta.url), "utf8")); cek(false, "hapus_outlet.sql harus ditolak"); }
  catch (e) { await db.exec("rollback").catch(() => {}); cek(/Ditolak, tidak ada yang dihapus: 1 outlet/.test(e.message) && e.message.includes(sebab), `hapus_outlet.sql ditolak (${sebab})`); }
  cek(await jml() === 13822, `tidak ada yang terhapus (${sebab})`);
  await pulihkan();
}
// Banyak penghalang: jumlah 7, contoh 5
const kodeFoto = ["31400018", "31400030", "31400010"];
for (const kd of kodeFoto) await sentuh["punya foto"](await idDari(kd));
const lain = (await db.query("select id from public.outlet where dibuat_oleh is null and kode_outlet not in ('31400018','31400030','31400010') order by kode_outlet limit 3")).rows;
for (const r of lain) await sentuh["dipakai cek outlet"](r.id);
await sentuh["diubah admin"](await idDari("31400010"));
const pb = await cariPenghalang(k);
cek(pb.jumlah === 6 && pb.contoh.length === 5 && pb.contoh.some((c) => c.sebab === "diubah admin, punya foto"), "6 penghalang, 5 contoh, sebab digabung");
try { await db.exec(readFileSync(new URL("./hapus_outlet.sql", import.meta.url), "utf8")); cek(false, "harus ditolak"); }
catch (e) { await db.exec("rollback").catch(() => {}); cek(/: 6 outlet/.test(e.message) && e.message.split("; ").length === 5, "hapus_outlet.sql: jumlah 6, 5 contoh"); console.log("   ", e.message.slice(0, 200)); }
cek(await jml() === 13822, "tidak ada yang terhapus (banyak)");
await pulihkan();
cek((await cariPenghalang(k)).jumlah === 0, "setelah dipulihkan tidak ada penghalang");

// 2. Outlet admin + CSV sintetis dengan berbagai kasus, --timpa

await db.exec(`insert into auth.users (id, email) values ('${adm}', 'adm@cws.test') on conflict do nothing;
insert into public.profiles (id, id_karyawan, nama, email, role) values ('${adm}', 'ADM1', 'Admin', 'adm@cws.test', 'admin') on conflict do nothing;`);
await db.exec(`begin; select set_config('request.jwt.claim.sub', '${adm}', true); set local role authenticated;
select public.simpan_outlet(null, '{"nama_outlet":"Toko Admin","kode_outlet":"ADM-1"}'::jsonb); commit;`);
const dir = join(tmpdir(), "uji_migrasi_outlet"); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
writeFileSync(join(dir, "data_outlet.csv"), [
  "Zona,Sektor,Kode Outlet,nama_outlet,alamat_outlet,latitude_longitude,foto_url,foto_file_id,id,status,updated_at,updated_by",
  'Z1,S1,K1,Satu, Jl A ,"-6.9, 108.5",,,11111111-1111-1111-1111-111111111111,active,26/08/2026 13:05,Budi',
  'Z1,S1,k1,Ganda,,"-6.9, 108.5",,,22222222-2222-2222-2222-222222222222,active,,',
  'Z1,S2,K3,Nonaktif,,"108.5 -6.9",http://drive/x,abc,bukan-uuid,nonaktif,kacau,Budi',
  'Z2,S2,adm-1,Bentrok,,,,,33333333-3333-3333-3333-333333333333,active,,',
  'Z2,S2,K5,,,,,,44444444-4444-4444-4444-444444444444,active,,',
  'Z2,S2,K6,Aneh,,,,,55555555-5555-5555-5555-555555555555,tutup,,',
  'Z2,,,Tanpa kode,,"1.0;nol",,,11111111-1111-1111-1111-111111111111,ACTIVE,,',
].join("\n"));
const d2 = bacaOutlet(dir);
cek(d2.outlet.length === 4 && d2.ditolak.length === 3, "sintetis: 4 lolos, 3 ditolak (kode ganda, nama kosong, status)");
cek(d2.idBaru.length === 2 && d2.idBaru.some(x => x.ket === "bukan uuid") && d2.idBaru.some(x => x.ket.startsWith("ganda")), "id bukan uuid & ganda → uuid baru");
cek(d2.koordinatLuar[0]?.ket === "kemungkinan lat/lng tertukar" && d2.koordinatTidakValid.length === 1 && d2.koordinatKosong.length === 1, "koordinat luar/tertukar, tidak valid, kosong");
cek(d2.waktuTidakValid.length === 1 && d2.outlet[0].diubah_pada === "2026-08-26T06:05:00.000Z", "updated_at d/m/y WIB & tidak valid");
cek(d2.outlet[0].alamat_outlet === "Jl A" && d2.fotoLama.length === 1 && d2.diubahOleh.get("Budi") === 2, "trim, foto lama, updated_by");
await db.exec("begin");
const h2 = await tulisOutlet(k, d2, 13822);
await db.exec("commit");
cek(h2.dihapusTimpa === 13822 && h2.konflikDb.length === 1 && h2.ditulis === 3 && h2.auditBaru === 0, "timpa: 13822 dihapus, 1 bentrok kode admin, 3 ditulis, audit 0");
const n2 = (await db.query("select count(*)::int total, count(*) filter (where dibuat_oleh is not null)::int admin, count(*) filter (where status='nonaktif' and alasan_nonaktif like 'Nonaktif di data lama%' and dinonaktifkan_pada is not null)::int na from public.outlet")).rows[0];
cek(n2.total === 4 && n2.admin === 1 && n2.na === 1, "outlet admin tetap, nonaktif + alasan + waktu");
tulisLaporan(dir, "--tulis", d2, h2, null);

// 3. hapus_outlet.sql
try { await db.exec("delete from public.outlet where dibuat_oleh is null"); cek(false, "delete tanpa mode harus gagal"); } catch (e) { cek(/nonaktifkan saja/.test(e.message), "delete biasa ditolak"); }
await db.exec(readFileSync(new URL("./hapus_outlet.sql", import.meta.url), "utf8"));
const n3 = (await db.query("select count(*)::int n from public.outlet")).rows[0].n;
cek(n3 === 1, "hapus_outlet.sql: hanya outlet admin tersisa");
console.log("SEMUA LULUS");
