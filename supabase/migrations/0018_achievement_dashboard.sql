-- =============================================================
-- 0018_achievement_dashboard.sql
-- Dashboard motoris (4.2) & admin (4.3):
--   - realisasi_kpi: total sebenarnya Call/EC P1/EC P2/EC GDP/Omset (keputusan No. 18:
--     kebutuhan per hari dihitung dari total, bukan rata-rata yang dibulatkan)
--   - _hitung_realisasi & override_realisasi mengisi total (override: nilai × HK aktual)
--   - achievement_periode: target, realisasi, persen, kekurangan, kebutuhan per hari, sisa HK, badge
--   - tren_harian_periode: total Call/EC P1/Omset semua motoris per hari kerja (admin)
-- Keputusan: No. 11, 18, 24.
-- =============================================================

-- ---------- Realisasi: total sebenarnya ----------
alter table public.realisasi_kpi
  add column total_call   integer check (total_call   >= 0),
  add column total_ec_p1  integer check (total_ec_p1  >= 0),
  add column total_ec_p2  integer check (total_ec_p2  >= 0),
  add column total_ec_gdp integer check (total_ec_gdp >= 0),
  add column total_omset  integer check (total_omset  >= 0);

comment on column public.realisasi_kpi.total_call is
  'Jumlah sebenarnya dari rekap (bukan rata-rata). Baris override: nilai override × hk_aktual. Null = baris lama di periode ditutup (achievement memakai rata-rata × HK).';

-- ---------- Hitung realisasi (internal): + kolom total ----------
create or replace function public._hitung_realisasi(p_periode_id uuid, p_karyawan_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periode public.periode_kpi;
  v_k       uuid;
  v_r       public.realisasi_kpi;
  v_tot     record;
  v_ada_target boolean;
  v_n       integer := 0;
begin
  select * into v_periode from public.periode_kpi where id = p_periode_id;
  if not found then
    return 0;
  end if;
  if v_periode.status = 'ditutup' then
    raise exception 'Periode % sudah ditutup; realisasi tidak dihitung ulang', public.label_periode(v_periode.bulan, v_periode.tahun)
      using errcode = 'P0001';
  end if;

  for v_k in
    select x.k from (
      select t.karyawan_id as k from public.target_kpi t where t.periode_id = p_periode_id and t.dihapus_pada is null
      union
      select r.karyawan_id from public.rekap_harian r
      where r.tanggal between v_periode.tgl_mulai and v_periode.tgl_selesai and r.dihapus_pada is null
      union
      select z.karyawan_id from public.realisasi_kpi z where z.periode_id = p_periode_id
    ) x
    where p_karyawan_id is null or x.k = p_karyawan_id
    order by 1
  loop
    if exists (select 1 from public.realisasi_kpi z where z.periode_id = p_periode_id and z.karyawan_id = v_k and z.is_override) then
      continue;
    end if;

    -- Total dari rekap: kategori/peran_kpi produk, bukan indeks kolom atau nama (temuan #3).
    with r as (
      select r.id, r.tanggal, r.call, r.ec_p1, r.ec_p2
      from public.rekap_harian r
      where r.karyawan_id = v_k
        and r.tanggal between v_periode.tgl_mulai and v_periode.tgl_selesai
        and r.dihapus_pada is null
    ), it as (
      select
        coalesce(sum(i.ec)  filter (where p.peran_kpi = 'gdp'),   0) as gdp,
        coalesce(sum(i.qty) filter (where p.kategori  = 'rokok'), 0) as omset,
        coalesce(sum(i.qty) filter (where p.peran_kpi = 'kopi'),  0) as kopi
      from public.rekap_harian_item i
      join r on r.id = i.rekap_id
      join public.produk p on p.id = i.produk_id
    )
    select
      (select count(distinct tanggal) from r)::integer as hk,
      (select coalesce(sum(call),  0) from r) as call,
      (select coalesce(sum(ec_p1), 0) from r) as ec_p1,
      (select coalesce(sum(ec_p2), 0) from r) as ec_p2,
      it.gdp, it.omset, it.kopi
    into v_tot
    from it;

    v_ada_target := exists (
      select 1 from public.target_kpi t where t.periode_id = p_periode_id and t.karyawan_id = v_k and t.dihapus_pada is null);

    if not v_ada_target and v_tot.hk = 0 then
      delete from public.realisasi_kpi where periode_id = p_periode_id and karyawan_id = v_k and not is_override;
      continue;
    end if;

    v_r.periode_id  := p_periode_id;
    v_r.karyawan_id := v_k;
    v_r.hk_aktual   := v_tot.hk;
    v_r.ec_p1       := public.rata_bulat(v_tot.ec_p1, v_tot.hk);
    v_r.ec_p2       := public.rata_bulat(v_tot.ec_p2, v_tot.hk);
    v_r.ec_gdp      := public.rata_bulat(v_tot.gdp,   v_tot.hk);
    v_r.omset       := public.rata_bulat(v_tot.omset, v_tot.hk);
    v_r.call        := public.rata_bulat(v_tot.call,  v_tot.hk);
    v_r.kopi        := v_tot.kopi::integer;
    v_r.status_kpi  := public.status_kpi_untuk(v_r);

    insert into public.realisasi_kpi as z (
      periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk_aktual, status_kpi,
      total_call, total_ec_p1, total_ec_p2, total_ec_gdp, total_omset, dihitung_pada, diubah_oleh
    )
    values (
      v_r.periode_id, v_r.karyawan_id, v_r.ec_p1, v_r.ec_p2, v_r.ec_gdp, v_r.omset, v_r.call, v_r.kopi,
      v_r.hk_aktual, v_r.status_kpi,
      v_tot.call::integer, v_tot.ec_p1::integer, v_tot.ec_p2::integer, v_tot.gdp::integer, v_tot.omset::integer,
      now(), auth.uid()
    )
    on conflict on constraint realisasi_kpi_periode_karyawan_unik do update set
      ec_p1 = excluded.ec_p1, ec_p2 = excluded.ec_p2, ec_gdp = excluded.ec_gdp, omset = excluded.omset,
      call = excluded.call, kopi = excluded.kopi, hk_aktual = excluded.hk_aktual,
      total_call = excluded.total_call, total_ec_p1 = excluded.total_ec_p1, total_ec_p2 = excluded.total_ec_p2,
      total_ec_gdp = excluded.total_ec_gdp, total_omset = excluded.total_omset,
      status_kpi = excluded.status_kpi, dihitung_pada = now(), diubah_oleh = auth.uid()
    where not z.is_override;
    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;

revoke all on function public._hitung_realisasi(uuid, uuid) from public, anon, authenticated;

-- ---------- Override: total = nilai override × HK aktual ----------
create or replace function public.override_realisasi(p_periode_id uuid, p_karyawan_id uuid, p_nilai jsonb, p_alasan text)
returns public.status_kpi
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r      public.realisasi_kpi;
  v_alasan text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_alasan := public.alasan_wajib(p_alasan);
  perform set_config('app.alasan', v_alasan, true);
  perform 1 from public.periode_kpi where id = p_periode_id;
  if not found then
    raise exception 'Periode tidak ditemukan' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles where id = p_karyawan_id and role = 'motoris') then
    raise exception 'Karyawan tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_nilai is null or jsonb_typeof(p_nilai) <> 'object' then
    raise exception 'Nilai override tidak valid' using errcode = 'P0001';
  end if;

  v_r.periode_id  := p_periode_id;
  v_r.karyawan_id := p_karyawan_id;
  v_r.ec_p1     := coalesce(public.bilangan_valid(p_nilai -> 'ec_p1',     'EC P1',     10000), 0);
  v_r.ec_p2     := coalesce(public.bilangan_valid(p_nilai -> 'ec_p2',     'EC P2',     10000), 0);
  v_r.ec_gdp    := coalesce(public.bilangan_valid(p_nilai -> 'ec_gdp',    'EC GDP',    10000), 0);
  v_r.omset     := coalesce(public.bilangan_valid(p_nilai -> 'omset',     'Omset',     1000000), 0);
  v_r.call      := coalesce(public.bilangan_valid(p_nilai -> 'call',      'Call',      10000), 0);
  v_r.kopi      := coalesce(public.bilangan_valid(p_nilai -> 'kopi',      'Kopi',      1000000), 0);
  v_r.hk_aktual := coalesce(public.bilangan_valid(p_nilai -> 'hk_aktual', 'HK aktual', 100), 0);
  v_r.status_kpi := public.status_kpi_untuk(v_r);

  insert into public.realisasi_kpi as z (
    periode_id, karyawan_id, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk_aktual, status_kpi,
    total_call, total_ec_p1, total_ec_p2, total_ec_gdp, total_omset,
    is_override, alasan, diubah_oleh
  )
  values (
    v_r.periode_id, v_r.karyawan_id, v_r.ec_p1, v_r.ec_p2, v_r.ec_gdp, v_r.omset, v_r.call, v_r.kopi,
    v_r.hk_aktual, v_r.status_kpi,
    v_r.call * v_r.hk_aktual, v_r.ec_p1 * v_r.hk_aktual, v_r.ec_p2 * v_r.hk_aktual,
    v_r.ec_gdp * v_r.hk_aktual, v_r.omset * v_r.hk_aktual,
    true, v_alasan, auth.uid()
  )
  on conflict on constraint realisasi_kpi_periode_karyawan_unik do update set
    ec_p1 = excluded.ec_p1, ec_p2 = excluded.ec_p2, ec_gdp = excluded.ec_gdp, omset = excluded.omset,
    call = excluded.call, kopi = excluded.kopi, hk_aktual = excluded.hk_aktual, status_kpi = excluded.status_kpi,
    total_call = excluded.total_call, total_ec_p1 = excluded.total_ec_p1, total_ec_p2 = excluded.total_ec_p2,
    total_ec_gdp = excluded.total_ec_gdp, total_omset = excluded.total_omset,
    is_override = true, alasan = excluded.alasan, diubah_oleh = auth.uid();

  return v_r.status_kpi;
end;
$$;

revoke all on function public.override_realisasi(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.override_realisasi(uuid, uuid, jsonb, text) to authenticated;

-- ---------- Isi total baris yang sudah ada (periode yang tidak ditutup) ----------
do $$
declare
  v_id uuid;
begin
  perform set_config('app.alasan', 'Migration 0018: isi total realisasi', true);
  for v_id in select id from public.periode_kpi where status <> 'ditutup' order by tgl_mulai loop
    perform public._hitung_realisasi(v_id);
  end loop;
  update public.realisasi_kpi z set
    total_call = z.call * z.hk_aktual, total_ec_p1 = z.ec_p1 * z.hk_aktual, total_ec_p2 = z.ec_p2 * z.hk_aktual,
    total_ec_gdp = z.ec_gdp * z.hk_aktual, total_omset = z.omset * z.hk_aktual
  where z.is_override
    and exists (select 1 from public.periode_kpi p where p.id = z.periode_id and p.status <> 'ditutup');
end;
$$;

-- ---------- Achievement ----------
-- Admin: semua motoris (atau satu); motoris aktif: hanya dirinya. 7 baris per karyawan,
-- urut dari yang paling tertinggal (badge keseluruhan, lalu rata-rata persen KPI bertarget).
--   sisa_hk   = greatest(0, target HK − HK aktual)
--   persen    = floor(realisasi × 100 / target); target 0 → null
--   kekurangan = greatest(0, target − realisasi)
--   kebutuhan_per_hari (EC P1/P2/GDP, Omset, Call) = sisa_hk > 0 ? greatest(0, ceil((target × target HK − total) / sisa_hk)) : 0;
--   Kopi & HK → null.
--   badge: target 0 → tanpa_target; real > target → over; real ≥ target → tercapai; sisa_hk 0 → waktu_habis;
--          real ≥ 80% target → hampir; selain itu jauh. Angka dibandingkan langsung (v1.3 memakai persen dibulatkan).
--   badge_keseluruhan = terburuk: jauh, waktu_habis, hampir, tercapai (termasuk over), tanpa_target.
create or replace function public.achievement_periode(p_periode_id uuid, p_karyawan_id uuid default null)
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
  dihitung_pada      timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_k uuid;
begin
  if public.is_admin() then
    v_k := p_karyawan_id;
  elsif exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'motoris' and pr.status = 'aktif')
        and (p_karyawan_id is null or p_karyawan_id = auth.uid()) then
    v_k := auth.uid();
  else
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  return query
  with peserta as (
    select t.karyawan_id as k from public.target_kpi t where t.periode_id = p_periode_id and t.dihapus_pada is null
    union
    select z.karyawan_id from public.realisasi_kpi z where z.periode_id = p_periode_id
  ), dasar as (
    select
      pr.id as k, pr.id_karyawan as idk, pr.nama as nm, pr.status as st,
      t.id is not null as ada_t,
      coalesce(z.hk_aktual, 0) > 0 as ada_r,
      coalesce(t.hk, 0) as t_hk,
      coalesce(z.hk_aktual, 0) as r_hk,
      greatest(0, coalesce(t.hk, 0) - coalesce(z.hk_aktual, 0)) as sisa,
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
  ), per_kpi as (
    select d.*, v.kd, v.ur, v.tgt, v.rl, v.tot
    from dasar d
    cross join lateral (values
      ('ec_p1'::public.kode_kpi,  1, coalesce(d.t_ec_p1,  0)::integer, d.r_ec_p1::integer,  d.s_ec_p1::integer),
      ('ec_p2'::public.kode_kpi,  2, coalesce(d.t_ec_p2,  0)::integer, d.r_ec_p2::integer,  d.s_ec_p2::integer),
      ('ec_gdp'::public.kode_kpi, 3, coalesce(d.t_ec_gdp, 0)::integer, d.r_ec_gdp::integer, d.s_ec_gdp::integer),
      ('omset'::public.kode_kpi,  4, coalesce(d.t_omset,  0)::integer, d.r_omset::integer,  d.s_omset::integer),
      ('call'::public.kode_kpi,   5, coalesce(d.t_call,   0)::integer, d.r_call::integer,   d.s_call::integer),
      ('kopi'::public.kode_kpi,   6, coalesce(d.t_kopi,   0)::integer, d.r_kopi::integer,   null::integer),
      ('hk'::public.kode_kpi,     7, d.t_hk::integer,                  d.r_hk::integer,     null::integer)
    ) v(kd, ur, tgt, rl, tot)
  ), hasil as (
    select
      p.*,
      case
        when p.tgt = 0 then 'tanpa_target'
        when p.rl > p.tgt then 'over'
        when p.rl >= p.tgt then 'tercapai'
        when p.sisa = 0 then 'waktu_habis'
        when p.rl * 10 >= p.tgt * 8 then 'hampir'
        else 'jauh'
      end as bdg,
      case when p.tgt = 0 then null else floor(p.rl * 100.0 / p.tgt)::integer end as pct,
      case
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
    g.ada_t, g.ada_r, g.ovr, g.st_kpi, g.dp
  from peringkat g
  join ringkas s on s.rk_k = g.k
  order by s.rk_min, s.rata nulls last, g.nm, g.k, g.ur;
end;
$$;

revoke all on function public.achievement_periode(uuid, uuid) from public, anon;
grant execute on function public.achievement_periode(uuid, uuid) to authenticated;

-- ---------- Tren harian (admin) ----------
-- Hari kerja (Sen–Jum, keputusan No. 11) dari tgl_mulai s/d min(tgl_selesai, hari ini);
-- jumlah semua motoris, rekap terhapus tidak dihitung. Omset = QTY rokok (N+ tidak ikut).
create or replace function public.tren_harian_periode(p_periode_id uuid)
returns table (tanggal date, call integer, ec_p1 integer, omset integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  return query
  select
    d.tgl,
    coalesce(sum(r.call), 0)::integer,
    coalesce(sum(r.ec_p1), 0)::integer,
    coalesce(sum(r.total_qty_rokok), 0)::integer
  from public.periode_kpi p
  cross join lateral (
    select g::date as tgl
    from generate_series(p.tgl_mulai, least(p.tgl_selesai, public.hari_ini_jakarta()), interval '1 day') g
  ) d
  left join public.v_rekap_harian_total r on r.tanggal = d.tgl
  where p.id = p_periode_id
    and extract(isodow from d.tgl) < 6
  group by d.tgl
  order by d.tgl;
end;
$$;

revoke all on function public.tren_harian_periode(uuid) from public, anon;
grant execute on function public.tren_harian_periode(uuid) to authenticated;
