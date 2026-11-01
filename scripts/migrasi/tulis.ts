// Penulisan ke database dalam SATU transaksi (dipanggil di dalam BEGIN … COMMIT/ROLLBACK oleh index.ts).
// Skrip berjalan sebagai koneksi DB langsung; auth.uid() diisi admin pertama agar fungsi admin
// (hitung_ulang_realisasi, override_realisasi) dan audit_log mencatat pelaku.
import type { Client } from "pg";
import type { RealisasiCsv } from "./baca.ts";
import { ALASAN, ALASAN_OVERRIDE, ALASAN_OVERRIDE_STATUS } from "./config.ts";
import { bulatSetengahAtas, labelPeriode } from "./format.ts";
import type { Rencana } from "./rencana.ts";

export type HasilTulis = {
  periodeId: Map<string, string>;
  jumlah: Record<string, number>;
  override: { id_karyawan: string; periode: string }[];
  /** Override karena status hitung ulang ≠ sheet (periode ditutup); status_akhir = status setelah override (dihitung dari nilai, keputusan No. 24b). */
  overrideStatus: { id_karyawan: string; periode: string; status_sheet: string; status_hitung: string; status_akhir: string }[];
  tanpaRealisasi: { id_karyawan: string; periode: string }[];
  auditBaru: number;
};

const kp = (b: number, t: number) => `${t}-${String(b).padStart(2, "0")}`;

export async function siapkanSesi(db: Client, adminId: string, mode: "impor" | "hapus"): Promise<void> {
  await db.query(
    `select set_config('app.alasan', $1, true), set_config('app.migrasi', $2, true),
            set_config('request.jwt.claim.sub', $3, true),
            set_config('request.jwt.claims', json_build_object('sub', $3::text, 'role', 'authenticated')::text, true)`,
    [mode === "impor" ? ALASAN : "Hapus hasil migrasi data v1.3", mode, adminId]);
}

async function catatBaris(db: Client, tabel: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.query(
    "insert into public.migrasi_baris (tabel, baris_id) select $1, unnest($2::uuid[]) on conflict do nothing", [tabel, ids]);
}

/** userId: id_karyawan → auth.users.id (akun nyata di --tulis, baris sementara di --uji). */
export async function tulisSemua(db: Client, r: Rencana, userId: Map<string, string>, realisasiCsv: RealisasiCsv[]): Promise<HasilTulis> {
  const jumlah: Record<string, number> = {};
  const audit0 = Number((await db.query("select count(*) as n from public.audit_log")).rows[0].n);

  // 1. Profil (admin tidak pernah diubah).
  const profilBaru: string[] = [];
  for (const k of r.karyawan) {
    const id = userId.get(k.id_karyawan)!;
    const res = await db.query<{ baru: boolean }>(
      `insert into public.profiles (id, id_karyawan, nama, email, role, dso, jabatan, no_hp, tanggal_masuk, status, bank, no_rek, wajib_ganti_password)
       values ($1, $2, $3, $4, 'motoris', $5, $6, $7, $8, $9::public.status_aktif, $10, $11, true)
       on conflict (id) do update set
         id_karyawan = excluded.id_karyawan, nama = excluded.nama, email = excluded.email, dso = excluded.dso,
         jabatan = excluded.jabatan, no_hp = excluded.no_hp, tanggal_masuk = excluded.tanggal_masuk,
         status = excluded.status, bank = excluded.bank, no_rek = excluded.no_rek
       where public.profiles.role = 'motoris'
       returning (xmax = 0) as baru`,
      [id, k.id_karyawan, k.nama, k.email, k.dso, k.jabatan, k.no_hp, k.tanggal_masuk, k.status, k.bank, k.no_rek]);
    if (res.rowCount === 0) throw new Error(`Profil ${k.id_karyawan} adalah admin; tidak diubah`);
    if (res.rows[0].baru && !k.profil_ada) profilBaru.push(id);
  }
  await catatBaris(db, "profiles", profilBaru);
  jumlah.profiles = r.karyawan.length;

  // 2. Harga sheet berlaku sejak tanggal rekap tertua, hanya bila berbeda dengan harga DB pada tanggal itu.
  const hargaBaru: string[] = [];
  if (r.tanggalTertua) {
    for (const h of r.hargaSheet) {
      const pada = await db.query<{ harga: number | null; persis: number | null }>(
        `select public.harga_produk_pada($1, $2) as harga,
                (select harga from public.produk_harga where produk_id = $1 and berlaku_mulai = $2) as persis`,
        [h.produk_id, r.tanggalTertua]);
      const { harga, persis } = pada.rows[0];
      if (harga !== h.harga) {
        if (persis !== null) throw new Error(`Harga ${h.kode} sudah ada untuk ${r.tanggalTertua} dengan nilai lain (${persis})`);
        const ins = await db.query<{ id: string }>(
          "insert into public.produk_harga (produk_id, harga, berlaku_mulai) values ($1, $2, $3) returning id",
          [h.produk_id, h.harga, r.tanggalTertua]);
        hargaBaru.push(ins.rows[0].id);
        r.detail.push({ jenis: "harga_baru", sheet: "Master_Produk", baris: null, kunci: h.kode,
          keterangan: `Harga sheet berlaku sejak ${r.tanggalTertua}`, nilai_sheet: h.harga, nilai_sistem: harga });
      }
      const sesudah = await db.query<{ berlaku_mulai: string; harga: number }>(
        "select berlaku_mulai, harga from public.produk_harga where produk_id = $1 and berlaku_mulai > $2 and harga <> $3 order by 1",
        [h.produk_id, r.tanggalTertua, h.harga]);
      for (const s of sesudah.rows) {
        r.detail.push({ jenis: "harga_db_sesudah", sheet: "Master_Produk", baris: null, kunci: h.kode,
          keterangan: `Harga DB mulai ${s.berlaku_mulai} berbeda; rekap sejak tanggal itu memakai harga DB`, nilai_sheet: h.harga, nilai_sistem: s.harga });
      }
    }
  }
  await catatBaris(db, "produk_harga", hargaBaru);
  jumlah.produk_harga = hargaBaru.length;

  // 3. Periode (semua nonaktif dulu; ditutup/diaktifkan di langkah terakhir).
  const periodeId = new Map<string, string>();
  for (const p of r.periode) {
    const res = await db.query<{ id: string }>(
      `insert into public.periode_kpi (bulan, tahun, tgl_mulai, tgl_selesai, status, hk_target, hk_target_manual)
       values ($1, $2, $3, $4, 'nonaktif', coalesce($5, 0),
               $5::int is not null and $5::int <> public.hitung_hari_kerja($3::date, $4::date))
       returning id`,
      [p.bulan, p.tahun, p.tgl_mulai, p.tgl_selesai, p.hk_sheet]);
    periodeId.set(kp(p.bulan, p.tahun), res.rows[0].id);
  }
  await catatBaris(db, "periode_kpi", [...periodeId.values()]);
  jumlah.periode_kpi = periodeId.size;
  const idK = (id: string) => userId.get(id)!;

  // 4. Target (trigger menghitung realisasi awal).
  const t = r.target;
  const tgt = await db.query<{ id: string }>(
    `insert into public.target_kpi (periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk)
     select * from unnest($1::uuid[], $2::uuid[], $3::int[], $4::int[], $5::int[], $6::int[], $7::int[], $8::int[], $9::int[])
     returning id`,
    [t.map((x) => periodeId.get(kp(x.bulan, x.tahun))), t.map((x) => idK(x.id_karyawan)), t.map((x) => x.ec_p1),
      t.map((x) => x.ec_p2), t.map((x) => x.ec_gdp), t.map((x) => x.omset), t.map((x) => x.call), t.map((x) => x.kopi), t.map((x) => x.hk)]);
  await catatBaris(db, "target_kpi", tgt.rows.map((x) => x.id));
  jumlah.target_kpi = tgt.rowCount ?? 0;

  // 5. Rekap + item (harga snapshot diisi trigger dari riwayat harga pada tanggal rekap). Tanpa stok_mutasi.
  const rk = r.rekap;
  const rek = await db.query<{ id: string }>(
    `insert into public.rekap_harian (karyawan_id, tanggal, call, ec_p1, ec_p2, tunai_gonusa)
     select * from unnest($1::uuid[], $2::date[], $3::int[], $4::int[], $5::int[], $6::bigint[])
     returning id`,
    [rk.map((x) => idK(x.id_karyawan)), rk.map((x) => x.tanggal), rk.map((x) => x.call), rk.map((x) => x.ec_p1),
      rk.map((x) => x.ec_p2), rk.map((x) => x.tunai_gonusa)]);
  await catatBaris(db, "rekap_harian", rek.rows.map((x) => x.id));
  jumlah.rekap_harian = rek.rowCount ?? 0;
  const it = rk.flatMap((x) => x.produk.map((p) => ({ k: idK(x.id_karyawan), t: x.tanggal, ...p })));
  const item = await db.query(
    `insert into public.rekap_harian_item (rekap_id, produk_id, ec, qty)
     select r.id, x.p, x.ec, x.qty
     from unnest($1::uuid[], $2::date[], $3::uuid[], $4::int[], $5::int[]) x(k, t, p, ec, qty)
     join public.rekap_harian r on r.karyawan_id = x.k and r.tanggal = x.t and r.dihapus_pada is null`,
    [it.map((x) => x.k), it.map((x) => x.t), it.map((x) => x.produk_id), it.map((x) => x.ec), it.map((x) => x.qty)]);
  jumlah.rekap_harian_item = item.rowCount ?? 0;

  // 6. Hitung ulang realisasi semua periode, lalu override (keputusan D) untuk pasangan tanpa rekap dan,
  //    di periode yang ditutup, pasangan yang statusnya berbeda dengan sheet. Periode terbaru tidak pernah di-override.
  for (const id of periodeId.values()) await db.query("select public.hitung_ulang_realisasi($1)", [id]);
  const override: HasilTulis["override"] = [];
  const adaRekap = new Set<string>();
  for (const x of rk) {
    const p = r.periode.find((q) => x.tanggal >= q.tgl_mulai && x.tanggal <= q.tgl_selesai);
    if (p) adaRekap.add(`${x.id_karyawan}|${kp(p.bulan, p.tahun)}`);
  }
  const kenal = new Set(r.karyawan.map((k) => k.id_karyawan));
  const kunciTerbaru = kp(r.periodeTerbaru.bulan, r.periodeTerbaru.tahun);
  const overrideStatus: HasilTulis["overrideStatus"] = [];
  const statusSekarang = async (pid: string, k: string) =>
    (await db.query<{ s: string }>("select status_kpi::text as s from public.realisasi_kpi where periode_id = $1 and karyawan_id = $2",
      [pid, idK(k)])).rows[0]?.s ?? null;
  const timpaDenganSheet = async (pid: string, s: RealisasiCsv, alasan: string) => {
    const nilai = {
      ec_p1: bulatSetengahAtas(s.ec_p1), ec_p2: bulatSetengahAtas(s.ec_p2), ec_gdp: bulatSetengahAtas(s.ec_gdp),
      omset: bulatSetengahAtas(s.omset), call: bulatSetengahAtas(s.call), kopi: bulatSetengahAtas(s.kopi), hk_aktual: s.hk,
    };
    await db.query("select public.override_realisasi($1, $2, $3::jsonb, $4)", [pid, idK(s.id_karyawan), JSON.stringify(nilai), alasan]);
    await db.query("select set_config('app.alasan', $1, true)", [ALASAN]); // override_realisasi mengganti app.alasan
  };
  for (const s of realisasiCsv) {
    const kunci = kp(s.bulan, s.tahun);
    const pid = periodeId.get(kunci);
    if (!pid || !kenal.has(s.id_karyawan) || kunci === kunciTerbaru) continue;
    if (!adaRekap.has(`${s.id_karyawan}|${kunci}`)) {
      await timpaDenganSheet(pid, s, ALASAN_OVERRIDE);
      override.push({ id_karyawan: s.id_karyawan, periode: labelPeriode(s.bulan, s.tahun) });
      continue;
    }
    const hitung = await statusSekarang(pid, s.id_karyawan);
    if (!s.status || !hitung || hitung === s.status) continue;
    await timpaDenganSheet(pid, s, ALASAN_OVERRIDE_STATUS);
    overrideStatus.push({
      id_karyawan: s.id_karyawan, periode: labelPeriode(s.bulan, s.tahun), status_sheet: s.status, status_hitung: hitung,
      status_akhir: (await statusSekarang(pid, s.id_karyawan)) ?? "-",
    });
  }
  const tanpa = await db.query<{ id_karyawan: string; bulan: number; tahun: number }>(
    `select p.id_karyawan, k.bulan, k.tahun from public.realisasi_kpi z
     join public.profiles p on p.id = z.karyawan_id join public.periode_kpi k on k.id = z.periode_id
     where z.periode_id = any($1::uuid[]) and z.hk_aktual = 0 and not z.is_override order by k.tahun, k.bulan, p.id_karyawan`,
    [[...periodeId.values()]]);
  const real = await db.query<{ id: string }>("select id from public.realisasi_kpi where periode_id = any($1::uuid[])", [[...periodeId.values()]]);
  await catatBaris(db, "realisasi_kpi", real.rows.map((x) => x.id));
  jumlah.realisasi_kpi = real.rowCount ?? 0;

  // 7. Insentif arsip (nilai & status apa adanya).
  const tglBayar = new Map<string, string>();
  const tanggalBayar = async (b: number, t: number) => {
    const k = kp(b, t);
    if (!tglBayar.has(k)) {
      const q = await db.query<{ d: string }>(
        `select coalesce((select tanggal_bayar from public.periode_gaji where bulan = $1::int and tahun = $2::int),
                         (public._periode_gaji_default($1::int, $2::int)).tanggal_bayar) as d`, [b, t]);
      tglBayar.set(k, q.rows[0].d);
    }
    return tglBayar.get(k)!;
  };
  const bulanBerikut = (b: number, t: number) => (b === 12 ? { b: 1, t: t + 1 } : { b: b + 1, t });
  const slipPerKode = new Map(r.slip.map((s) => [s.id_slip, s]));
  const insentifId = new Map<string, string>();
  for (const i of r.insentif) {
    let dibayar: string | null = null;
    if (i.status_bayar_final === "sudah") {
      const s = i.dipakai_slip ? slipPerKode.get(i.dipakai_slip) : undefined;
      const n = s ? { b: s.bulan, t: s.tahun } : bulanBerikut(i.bulan, i.tahun);
      dibayar = await tanggalBayar(n.b, n.t);
    }
    const res = await db.query<{ id: string }>(
      `insert into public.insentif (periode_id, karyawan_id, status_kpi, insentif_ec_p1, insentif_ec_p2, insentif_ec_gdp,
         insentif_omset, total, status_bayar, dibayar_pada, sumber)
       values ($1, $2, $3::public.status_kpi, $4, $5, $6, $7, $8, $9::public.status_bayar, $10, 'migrasi') returning id`,
      [periodeId.get(kp(i.bulan, i.tahun)), idK(i.id_karyawan), i.status, i.ec_p1, i.ec_p2, i.ec_gdp, i.omset, i.total,
        i.status_bayar_final, dibayar]);
    insentifId.set(i.id_insentif, res.rows[0].id);
  }
  await catatBaris(db, "insentif", [...insentifId.values()]);
  jumlah.insentif = insentifId.size;

  // 8. Slip arsip (periode gaji & nomor diisi trigger), status dibayar, tanpa PDF.
  const pgSebelum = new Set((await db.query<{ id: string }>("select id from public.periode_gaji")).rows.map((x) => x.id));
  const slipId: string[] = [];
  for (const s of r.slip) {
    const dibayar = await tanggalBayar(s.bulan, s.tahun);
    const ins = s.insentif_tautan ? insentifId.get(s.insentif_tautan) ?? null : null;
    const res = await db.query<{ id: string }>(
      `insert into public.slip_gaji (karyawan_id, bulan, tahun, insentif_id, parameter_gaji_id, hk_target, hk_aktual,
         hk_target_manual, hk_aktual_manual, gaji_pokok, uang_bensin, uang_makan, tunjangan_tetap, insentif, total_penerimaan,
         pph21, bpjs_tk, bpjs_kes, jaminan, biaya_transfer, total_potongan, diterima, status, final_pada, dibayar_pada, sumber)
       values ($1, $2::int, $3::int, $4, public.parameter_gaji_untuk_bulan($2::int, $3::int), $5, $6, true, true, $7, $8, $9, $10, $11, $12,
               $13, $14, $15, $16, $17, $18, $19, 'dibayar', $20::date, $20::date, 'migrasi')
       returning id`,
      [idK(s.id_karyawan), s.bulan, s.tahun, ins, s.hk_target, s.hk_aktual, s.gaji, s.bensin, s.makan, s.tunjangan, s.insentif,
        s.sub_total, s.pph21, s.bpjs_tk, s.bpjs_kes, s.jaminan, s.biaya_tf, s.total_potongan, s.diterima, dibayar]);
    slipId.push(res.rows[0].id);
    if (ins) {
      await db.query(
        `update public.insentif set dibayar_lewat_slip_id = $1,
           dibayar_pada = (select dibayar_pada from public.slip_gaji where id = $1)
         where id = $2 and status_bayar = 'sudah'`, [res.rows[0].id, ins]);
    }
  }
  await catatBaris(db, "slip_gaji", slipId);
  jumlah.slip_gaji = slipId.length;
  const pgBaru = (await db.query<{ id: string }>("select id from public.periode_gaji")).rows.map((x) => x.id).filter((x) => !pgSebelum.has(x));
  await catatBaris(db, "periode_gaji", pgBaru);
  jumlah.periode_gaji = pgBaru.length;

  // 9. Tutup periode lama, aktifkan periode terbaru (keputusan No. 6).
  const terbaru = periodeId.get(kp(r.periodeTerbaru.bulan, r.periodeTerbaru.tahun))!;
  await db.query("update public.periode_kpi set status = 'ditutup' where id = any($1::uuid[]) and id <> $2",
    [[...periodeId.values()], terbaru]);
  await db.query("update public.periode_kpi set status = 'aktif' where id = $1", [terbaru]);

  const audit1 = Number((await db.query("select count(*) as n from public.audit_log")).rows[0].n);
  return {
    periodeId, jumlah, override, overrideStatus,
    tanpaRealisasi: tanpa.rows.map((x) => ({ id_karyawan: x.id_karyawan, periode: labelPeriode(x.bulan, x.tahun) })),
    auditBaru: audit1 - audit0,
  };
}
