// Penulisan outlet dalam SATU transaksi (BEGIN … COMMIT/ROLLBACK diatur index.ts).
// Koneksi DB langsung + app.migrasi='impor': audit_log dilewati, diubah_pada dari sheet dipertahankan,
// dibuat_oleh/diubah_oleh null (penanda hasil impor, keputusan No. 36).
import type { Client } from "pg";
import { ALASAN_NONAKTIF_IMPOR, type DataOutlet, type OutletImpor } from "./baca.ts";

const UKURAN_POTONG = 500;

export type HasilTulis = {
  dihapusTimpa: number;
  ditulis: number;
  konflikDb: { baris: number; kode: string; nama: string; nilai: string; alasan: string }[];
  db: { impor: number; berkoordinat: number; nonaktif: number; total: number };
  auditBaru: number;
};

export async function setMode(db: Client, mode: "impor" | "hapus"): Promise<void> {
  await db.query("select set_config('app.migrasi', $1, true)", [mode]);
}

/** Jumlah outlet hasil impor (dibuat_oleh null) yang sudah ada. */
export async function jumlahImporLama(db: Client): Promise<number> {
  return Number((await db.query("select count(*) as n from public.outlet where dibuat_oleh is null")).rows[0].n);
}

export type Penghalang = { jumlah: number; contoh: { kode: string | null; nama: string; sebab: string }[] };

/**
 * Outlet hasil impor yang sudah disentuh setelah impor (diubah admin, punya foto, atau dirujuk cek outlet).
 * Selama ada, --timpa ditolak tanpa menghapus apa pun (aturan sama di hapus_outlet.sql).
 */
export async function cariPenghalang(db: Client): Promise<Penghalang> {
  const res = await db.query<{ jumlah: string; kode: string | null; nama: string; sebab: string }>(
    `with t as (
       select o.kode_outlet as kode, o.nama_outlet as nama,
              concat_ws(', ',
                case when o.diubah_oleh is not null then 'diubah admin' end,
                case when o.foto_path is not null then 'punya foto' end,
                case when exists (select 1 from public.cek_outlet_item i where i.outlet_id = o.id) then 'dipakai cek outlet' end) as sebab
       from public.outlet o
       where o.dibuat_oleh is null
     )
     select count(*) over () as jumlah, kode, nama, sebab from t where sebab <> ''
     order by kode nulls last, nama limit 5`);
  return { jumlah: Number(res.rows[0]?.jumlah ?? 0), contoh: res.rows.map(({ kode, nama, sebab }) => ({ kode, nama, sebab })) };
}

export function pesanPenghalang(p: Penghalang): string {
  return `Ditolak, tidak ada yang dihapus: ${p.jumlah} outlet hasil impor sudah disentuh setelah impor. Contoh: ` +
    p.contoh.map((c) => `${c.kode ?? "(tanpa kode)"} ${c.nama} (${c.sebab})`).join("; ");
}

/** Baris yang id atau kodenya sudah ada di database (mis. outlet tambahan admin) → ditolak, bukan ditimpa. */
async function pisahKonflik(db: Client, outlet: OutletImpor[]): Promise<{ aman: OutletImpor[]; konflik: HasilTulis["konflikDb"] }> {
  const res = await db.query<{ id: string; kode: string | null; nama: string }>(
    `select id::text, upper(kode_outlet) as kode, nama_outlet as nama from public.outlet
     where id = any($1::uuid[]) or upper(kode_outlet) = any($2::text[])`,
    [outlet.map((o) => o.id), outlet.filter((o) => o.kode_outlet).map((o) => o.kode_outlet!.toUpperCase())]);
  const perId = new Map(res.rows.map((r) => [r.id, r.nama]));
  const perKode = new Map(res.rows.filter((r) => r.kode).map((r) => [r.kode!, r.nama]));
  const aman: OutletImpor[] = [];
  const konflik: HasilTulis["konflikDb"] = [];
  for (const o of outlet) {
    const dasar = { baris: o.baris, kode: o.kode_outlet ?? "", nama: o.nama_outlet };
    if (perId.has(o.id)) konflik.push({ ...dasar, nilai: o.id, alasan: `id sudah ada di database (${perId.get(o.id)})` });
    else if (o.kode_outlet && perKode.has(o.kode_outlet.toUpperCase()))
      konflik.push({ ...dasar, nilai: o.kode_outlet, alasan: `Kode sudah dipakai outlet di database (${perKode.get(o.kode_outlet.toUpperCase())})` });
    else aman.push(o);
  }
  return { aman, konflik };
}

export async function tulisOutlet(db: Client, data: DataOutlet, timpa: number): Promise<HasilTulis> {
  const audit0 = Number((await db.query("select count(*) as n from public.audit_log")).rows[0].n);

  let dihapusTimpa = 0;
  if (timpa > 0) {
    // Dicek ulang di dalam transaksi (kunci tabel) agar tidak ada perubahan admin di antara cek dan hapus.
    await db.query("lock table public.outlet in share row exclusive mode");
    const p = await cariPenghalang(db);
    if (p.jumlah > 0) throw new Error(pesanPenghalang(p));
    await setMode(db, "hapus");
    dihapusTimpa = (await db.query("delete from public.outlet where dibuat_oleh is null")).rowCount ?? 0;
  }
  await setMode(db, "impor");

  const { aman, konflik } = await pisahKonflik(db, data.outlet);
  let ditulis = 0;
  for (let i = 0; i < aman.length; i += UKURAN_POTONG) {
    const p = aman.slice(i, i + UKURAN_POTONG);
    const res = await db.query(
      `insert into public.outlet (id, zona, sektor, kode_outlet, nama_outlet, alamat_outlet, lat, lng, status,
                                  dibuat_oleh, diubah_oleh, diubah_pada, alasan_nonaktif, dinonaktifkan_pada)
       select u.id, u.zona, u.sektor, u.kode, u.nama, u.alamat, u.lat, u.lng, u.status::public.status_aktif,
              null, null, u.diubah_pada,
              case when u.status = 'nonaktif' then $11 end,
              case when u.status = 'nonaktif' then now() end
       from unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
                   $7::float8[], $8::float8[], $9::text[], $10::timestamptz[])
            as u(id, zona, sektor, kode, nama, alamat, lat, lng, status, diubah_pada)`,
      [p.map((o) => o.id), p.map((o) => o.zona), p.map((o) => o.sektor), p.map((o) => o.kode_outlet),
       p.map((o) => o.nama_outlet), p.map((o) => o.alamat_outlet), p.map((o) => o.lat), p.map((o) => o.lng),
       p.map((o) => o.status), p.map((o) => o.diubah_pada), ALASAN_NONAKTIF_IMPOR]);
    ditulis += res.rowCount ?? 0;
  }

  const c = (await db.query<{ impor: string; berkoordinat: string; nonaktif: string; total: string }>(
    `select count(*) filter (where dibuat_oleh is null) as impor,
            count(*) filter (where dibuat_oleh is null and lat is not null) as berkoordinat,
            count(*) filter (where dibuat_oleh is null and status = 'nonaktif') as nonaktif,
            count(*) as total
     from public.outlet`)).rows[0];
  const audit1 = Number((await db.query("select count(*) as n from public.audit_log")).rows[0].n);
  return {
    dihapusTimpa, ditulis, konflikDb: konflik,
    db: { impor: Number(c.impor), berkoordinat: Number(c.berkoordinat), nonaktif: Number(c.nonaktif), total: Number(c.total) },
    auditBaru: audit1 - audit0,
  };
}
