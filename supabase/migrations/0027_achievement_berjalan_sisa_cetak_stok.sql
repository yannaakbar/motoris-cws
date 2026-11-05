-- =============================================================
-- 0027_achievement_berjalan_sisa_cetak_stok.sql (keputusan No. 35)
-- (A) achievement_periode: hari berjalan, khusus tampilan periode aktif. Realisasi resmi
--     (realisasi_kpi, menu Realisasi KPI), status LOLOS/GUGUR, insentif, dan slip TIDAK berubah.
-- (B) data_cetak_stok: Sisa hanya dari motoris yang sudah rekap tanggal itu; Penjualan tetap
--     Stok Awal − Sisa − Sisa Pembawaan. Field baru rekap_motoris (tampilan bantu).
-- =============================================================

-- ---------- (A) Achievement ----------
-- Periode berstatus aktif:
--   hari_berjalan = hari kerja dalam periode s/d kemarin yang "ada kegiatan", + 1 bila motoris sudah rekap hari ini
--                   (hari ini harus hari kerja dalam periode); maksimal jumlah hari kerja periode.
--                   Ada kegiatan = ada bon (stok_mutasi bon_awal/penambahan motoris mana pun, atau baris bon_stok_harian)
--                   atau ada rekap tidak terhapus motoris mana pun. Tanpa kegiatan = libur.
--                   Rekap ikut dihitung karena rekap migrasi v1.3 tidak punya mutasi stok (keputusan No. 29).
--   realisasi     = rata_bulat(total, hari_berjalan) untuk EC P1/P2/GDP, Omset, Call; Kopi = total; HK = HK aktual
--   sisa_hk       = greatest(0, target HK − hari_berjalan); 0 setelah tgl_selesai
--   kebutuhan_per_hari = sisa_hk > 0 ? greatest(0, ceil((target × target HK − total) / sisa_hk)) : 0;
--                        Kopi = sisa_hk > 0 ? ceil(greatest(0, target − total) / sisa_hk) : 0; HK → null
--   badge KPI HK  : target HK − HK aktual > sisa_hk → waktu_habis walau periode belum selesai
-- Periode tidak aktif: angka resmi seperti 0018 (hari_berjalan = HK aktual, sisa_hk = target HK − HK aktual, Kopi null).
-- realisasi_resmi selalu nilai dari realisasi_kpi.
drop function public.achievement_periode(uuid, uuid);

create function public.achievement_periode(p_periode_id uuid, p_karyawan_id uuid default null)
returns table (
  karyawan_id        uuid,
  id_karyawan        text,
  nama               text,
  status_karyawan    public.status_aktif,
  kpi                public.kode_kpi,
  urutan             integer,
  target             integer,
  realisasi          integer,
  persen             integer,
  kekurangan         integer,
  kebutuhan_per_hari integer,
  hk_target          integer,
  hk_aktual          integer,
  sisa_hk            integer,
  badge              text,
  badge_keseluruhan  text,
  ada_target         boolean,
  ada_rekap          boolean,
  is_override        boolean,
  status_kpi         public.status_kpi,
  dihitung_pada      timestamptz,
  realisasi_resmi    integer,
  hari_berjalan      integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_k        uuid;
  v_mulai    date;
  v_selesai  date;
  v_aktif    boolean;
  v_hari_ini date := public.hari_ini_jakarta();
  v_batas    date;
  v_lalu     integer := 0;
  v_maks     integer := 0;
  v_lewat    boolean := false;
  v_hari_ini_kerja boolean := false;
begin
  if public.is_admin() then
    v_k := p_karyawan_id;
  elsif exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'motoris' and pr.status = 'aktif')
        and (p_karyawan_id is null or p_karyawan_id = auth.uid()) then
    v_k := auth.uid();
  else
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  select pk.tgl_mulai, pk.tgl_selesai, pk.status = 'aktif'
  into v_mulai, v_selesai, v_aktif
  from public.periode_kpi pk
  where pk.id = p_periode_id;
  v_aktif := coalesce(v_aktif, false);

  if v_aktif then
    v_batas := least(v_hari_ini - 1, v_selesai);
    v_maks  := public.hitung_hari_kerja(v_mulai, v_selesai);
    v_lewat := v_hari_ini > v_selesai;
    v_hari_ini_kerja := v_hari_ini between v_mulai and v_selesai and extract(isodow from v_hari_ini) < 6;
    select count(*)::integer into v_lalu
    from (
      select m.tanggal from public.stok_mutasi m
      where m.tanggal between v_mulai and v_batas and m.jenis in ('bon_awal', 'penambahan')
      union
      select b.tanggal from public.bon_stok_harian b
      where b.tanggal between v_mulai and v_batas
      union
      select r.tanggal from public.rekap_harian r
      where r.tanggal between v_mulai and v_batas and r.dihapus_pada is null
    ) h
    where extract(isodow from h.tanggal) < 6;
  end if;

  return query
  with peserta as (
    select t.karyawan_id as k from public.target_kpi t where t.periode_id = p_periode_id and t.dihapus_pada is null
    union
    select z.karyawan_id from public.realisasi_kpi z where z.periode_id = p_periode_id
  ), awal as (
    select
      pr.id as k, pr.id_karyawan as idk, pr.nama as nm, pr.status as st,
      t.id is not null as ada_t,
      coalesce(z.hk_aktual, 0) > 0 as ada_r,
      coalesce(t.hk, 0) as t_hk,
      coalesce(z.hk_aktual, 0) as r_hk,
      case when v_aktif then least(
        v_lalu + case when v_hari_ini_kerja and exists (
          select 1 from public.rekap_harian r
          where r.karyawan_id = pr.id and r.tanggal = v_hari_ini and r.dihapus_pada is null
        ) then 1 else 0 end,
        v_maks)
      else coalesce(z.hk_aktual, 0) end as hb,
      coalesce(z.is_override, false) as ovr,
      z.status_kpi as st_kpi,
      z.dihitung_pada as dp,
      t.ec_p1 as t_ec_p1, t.ec_p2 as t_ec_p2, t.ec_gdp as t_ec_gdp, t.omset as t_omset, t.call as t_call, t.kopi as t_kopi,
      coalesce(z.ec_p1, 0) as r_ec_p1, coalesce(z.ec_p2, 0) as r_ec_p2, coalesce(z.ec_gdp, 0) as r_ec_gdp,
      coalesce(z.omset, 0) as r_omset, coalesce(z.call, 0) as r_call, coalesce(z.kopi, 0) as r_kopi,
      -- Baris lama di periode ditutup belum punya total → rata-rata × HK aktual.
      coalesce(z.total_ec_p1,  z.ec_p1  * z.hk_aktual, 0) as s_ec_p1,
      coalesce(z.total_ec_p2,  z.ec_p2  * z.hk_aktual, 0) as s_ec_p2,
      coalesce(z.total_ec_gdp, z.ec_gdp * z.hk_aktual, 0) as s_ec_gdp,
      coalesce(z.total_omset,  z.omset  * z.hk_aktual, 0) as s_omset,
      coalesce(z.total_call,   z.call   * z.hk_aktual, 0) as s_call
    from peserta x
    join public.profiles pr on pr.id = x.k and pr.role = 'motoris'
    left join public.target_kpi t on t.periode_id = p_periode_id and t.karyawan_id = x.k and t.dihapus_pada is null
    left join public.realisasi_kpi z on z.periode_id = p_periode_id and z.karyawan_id = x.k
    where v_k is null or x.k = v_k
  ), dasar as (
    select
      a.*,
      case when v_lewat then 0 else greatest(0, a.t_hk - a.hb) end as sisa
    from awal a
  ), per_kpi as (
    select
      d.*, v.kd, v.ur, v.tgt, v.resmi, v.tot,
      case when v_aktif and v.tot is not null then public.rata_bulat(v.tot::numeric, d.hb::integer) else v.resmi end as rl
    from dasar d
    cross join lateral (values
      ('ec_p1'::public.kode_kpi,  1, coalesce(d.t_ec_p1,  0)::integer, d.r_ec_p1::integer,  d.s_ec_p1::integer),
      ('ec_p2'::public.kode_kpi,  2, coalesce(d.t_ec_p2,  0)::integer, d.r_ec_p2::integer,  d.s_ec_p2::integer),
      ('ec_gdp'::public.kode_kpi, 3, coalesce(d.t_ec_gdp, 0)::integer, d.r_ec_gdp::integer, d.s_ec_gdp::integer),
      ('omset'::public.kode_kpi,  4, coalesce(d.t_omset,  0)::integer, d.r_omset::integer,  d.s_omset::integer),
      ('call'::public.kode_kpi,   5, coalesce(d.t_call,   0)::integer, d.r_call::integer,   d.s_call::integer),
      ('kopi'::public.kode_kpi,   6, coalesce(d.t_kopi,   0)::integer, d.r_kopi::integer,   null::integer),
      ('hk'::public.kode_kpi,     7, d.t_hk::integer,                  d.r_hk::integer,     null::integer)
    ) v(kd, ur, tgt, resmi, tot)
  ), hasil as (
    select
      p.*,
      case
        when p.tgt = 0 then 'tanpa_target'
        when p.rl > p.tgt then 'over'
        when p.rl >= p.tgt then 'tercapai'
        when p.sisa = 0 then 'waktu_habis'
        when v_aktif and p.kd = 'hk' and p.tgt - p.rl > p.sisa then 'waktu_habis'
        when p.rl * 10 >= p.tgt * 8 then 'hampir'
        else 'jauh'
      end as bdg,
      case when p.tgt = 0 then null else floor(p.rl * 100.0 / p.tgt)::integer end as pct,
      case
        when p.kd = 'kopi' then
          case when not v_aktif then null
               when p.sisa > 0 then ceil(greatest(0, p.tgt - p.rl)::numeric / p.sisa)::integer
               else 0 end
        when p.tot is null then null
        when p.sisa > 0 then greatest(0, ceil((p.tgt::numeric * p.t_hk - p.tot) / p.sisa))::integer
        else 0
      end as butuh
    from per_kpi p
  ), peringkat as (
    select
      h.*,
      case h.bdg when 'jauh' then 1 when 'waktu_habis' then 2 when 'hampir' then 3
                 when 'tercapai' then 4 when 'over' then 4 else 5 end as rk
    from hasil h
  ), ringkas as (
    select
      g.k as rk_k,
      min(g.rk) as rk_min,
      avg(least(g.pct, 100)) filter (where g.tgt > 0) as rata
    from peringkat g
    group by g.k
  )
  select
    g.k, g.idk, g.nm, g.st, g.kd, g.ur, g.tgt, g.rl, g.pct,
    greatest(0, g.tgt - g.rl), g.butuh, g.t_hk::integer, g.r_hk::integer, g.sisa::integer,
    g.bdg,
    (array['jauh', 'waktu_habis', 'hampir', 'tercapai', 'tanpa_target'])[s.rk_min],
    g.ada_t, g.ada_r, g.ovr, g.st_kpi, g.dp, g.resmi, g.hb::integer
  from peringkat g
  join ringkas s on s.rk_k = g.k
  order by s.rk_min, s.rata nulls last, g.nm, g.k, g.ur;
end;
$$;

revoke all on function public.achievement_periode(uuid, uuid) from public, anon;
grant execute on function public.achievement_periode(uuid, uuid) to authenticated;

-- ---------- (B) Cetak stok ----------
-- Seperti 0025, kecuali:
--   Sisa per produk = Σ mutasi HANYA dari motoris yang punya rekap tidak terhapus tanggal itu
--   rekap_motoris   = { sudah, total, belum: [{ karyawan_id, nama }] } untuk motoris dengan Σ bon awal + penambahan > 0
-- Stok Awal, Sisa Pembawaan, keluar_ke_motoris, penjualan_rekap, dan rumus Penjualan tidak berubah.
create or replace function public.data_cetak_stok(p_tanggal date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_baris jsonb;
  v_rekap jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;

  with sudah as (
    select distinct r.karyawan_id
    from public.rekap_harian r
    where r.tanggal = p_tanggal and r.dihapus_pada is null
  ),
  m as (
    select
      m.produk_id,
      bool_or(m.jenis in ('bon_awal', 'penambahan')) as ada_bon,
      count(distinct m.karyawan_id) filter (where m.jenis = 'bon_awal')::integer as n_bon,
      coalesce(sum(m.qty) filter (where m.jenis = 'bon_awal'), 0)::integer   as bon_awal,
      coalesce(sum(m.qty) filter (where m.jenis = 'penambahan'), 0)::integer as penambahan,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'terjual'), 0))::integer as terjual,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'nplus'), 0))::integer   as nplus,
      coalesce(sum(m.qty) filter (where u.karyawan_id is not null), 0)::integer as sisa
    from public.stok_mutasi m
    left join sudah u on u.karyawan_id = m.karyawan_id
    where m.tanggal = p_tanggal
    group by m.produk_id
  ),
  -- Full join: produk dengan flat total terisi tetap muncul walau belum ada mutasi sama sekali.
  a as (
    select
      produk_id,
      coalesce(m.n_bon, 0) as n_bon,
      coalesce(m.bon_awal, 0) as bon_awal,
      coalesce(m.penambahan, 0) as penambahan,
      coalesce(m.terjual, 0) as terjual,
      coalesce(m.nplus, 0) as nplus,
      coalesce(m.sisa, 0) as sisa,
      coalesce(m.bon_awal, 0) + coalesce(m.penambahan, 0) as keluar,
      b.flat_total, b.qty_per_motoris as qty_harian, b.sisa_pembawaan as sisa_pembawaan_harian
    from m
    full join (select * from public.bon_stok_harian where tanggal = p_tanggal) b using (produk_id)
    where coalesce(m.ada_bon, false) or b.flat_total is not null
  ),
  s as (
    select a.*, p.kode, p.nama, coalesce(p.nama_cetak, p.nama) as label, p.kategori, p.satuan,
      p.isi_per_bal, p.urutan, p.is_flat,
      coalesce(a.qty_harian, p.flat_per_motoris, 0) as qty_per_motoris,
      coalesce(a.sisa_pembawaan_harian, 0) as sisa_pembawaan,
      case when a.flat_total is null and a.n_bon = 0 then 'tanpa_bon_awal' when p.kategori = 'rokok' then 'rokok' else 'gonusa' end as bagian,
      (a.flat_total is not null or (a.n_bon > 0 and p.is_flat)) as flat,
      case when a.flat_total is not null then a.flat_total
           when a.n_bon > 0 and p.is_flat then coalesce(a.qty_harian, p.flat_per_motoris, 0) * a.n_bon
           else a.keluar end as stok_awal
    from a
    join public.produk p on p.id = a.produk_id
  ),
  h as (
    select s.*, s.stok_awal - s.sisa - s.sisa_pembawaan as penjualan, s.terjual + s.nplus as penjualan_rekap
    from s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'produk_id', produk_id, 'kode', kode, 'nama', nama, 'label', label, 'kategori', kategori,
      'satuan', satuan, 'isi_per_bal', isi_per_bal, 'bagian', bagian, 'flat', flat,
      'jumlah_motoris', n_bon, 'qty_per_motoris', case when flat then qty_per_motoris end,
      'bon_awal', bon_awal, 'penambahan', penambahan, 'terjual', terjual, 'nplus', nplus,
      'stok_awal', stok_awal, 'penjualan', penjualan, 'sisa', sisa,
      'sisa_pembawaan', sisa_pembawaan,
      -- Tampilan bantu (tidak dicetak).
      'flat_total', flat_total,
      'keluar_ke_motoris', keluar,
      'penjualan_rekap', penjualan_rekap,
      'selisih_penjualan', penjualan - penjualan_rekap,
      'peringatan', case when is_flat and flat_total is null then 'Flat total belum diisi' end,
      'selisih_bon_awal', case when flat and flat_total is null then stok_awal - bon_awal end,
      'bawaan_pecah', case when satuan = 'bks' then public._pecah_bks(stok_awal, isi_per_bal) end,
      'sisa_pecah',   case when satuan = 'bks' then public._pecah_bks(sisa, isi_per_bal) end
    ) order by case bagian when 'rokok' then 1 when 'gonusa' then 2 else 3 end, urutan, nama), '[]'::jsonb)
  into v_baris
  from h;

  -- Motoris yang punya bon tanggal itu (Σ > 0) beserta status rekapnya.
  with pembon as (
    select m.karyawan_id
    from public.stok_mutasi m
    where m.tanggal = p_tanggal and m.jenis in ('bon_awal', 'penambahan')
    group by m.karyawan_id
    having sum(m.qty) > 0
  ),
  st as (
    select b.karyawan_id, pr.nama,
      exists (
        select 1 from public.rekap_harian r
        where r.karyawan_id = b.karyawan_id and r.tanggal = p_tanggal and r.dihapus_pada is null
      ) as sudah
    from pembon b
    join public.profiles pr on pr.id = b.karyawan_id
  )
  select jsonb_build_object(
    'sudah', count(*) filter (where st.sudah),
    'total', count(*),
    'belum', coalesce(
      jsonb_agg(jsonb_build_object('karyawan_id', st.karyawan_id, 'nama', st.nama) order by st.nama) filter (where not st.sudah),
      '[]'::jsonb)
  )
  into v_rekap
  from st;

  return jsonb_build_object(
    'tanggal', p_tanggal,
    'rokok',          coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'rokok'), '[]'::jsonb),
    'gonusa',         coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'gonusa'), '[]'::jsonb),
    'tanpa_bon_awal', coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'tanpa_bon_awal'), '[]'::jsonb),
    'rekap_motoris',  v_rekap
  );
end;
$$;

revoke all on function public.data_cetak_stok(date) from public, anon;
grant execute on function public.data_cetak_stok(date) to authenticated;
