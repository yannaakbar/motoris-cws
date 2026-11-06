-- =============================================================
-- 0028_notifikasi.sql — Notifikasi Web Push (Langkah 15b, keputusan No. 31 & 35)
-- Fitur di luar PRD. Tiga jenis notifikasi Senin–Jumat:
--   bon_siap        08.30 WIB (+ susulan saat generate bon hari ini setelah 08.30) → /motoris/stok
--   info_kpi        09.30 WIB, hanya motoris yang punya bon hari itu              → /motoris/kpi
--   pengingat_rekap 14.00 WIB, punya bon, belum rekap, setoran rokok belum dicetak → /motoris/rekap
-- Penjadwal (pg_cron + pg_net + Vault) TIDAK di migration ini: lihat docs/notifikasi_penjadwal.sql.
--
-- Isi:
--   1. _achievement_periode(periode, karyawan, hari_ini): isi achievement_periode 0027 dipindah ke
--      fungsi internal tanpa cek akses (dipakai ringkasan KPI notifikasi); achievement_periode menjadi
--      pembungkus dengan cek akses yang sama. Hasil tidak berubah.
--   2. profiles.notifikasi_aktif + atur_notifikasi(p_aktif) untuk motoris.
--   3. push_langganan (langganan Web Push per perangkat) + simpan_langganan / hapus_langganan.
--   4. notifikasi_terkirim (klaim anti-dobel per karyawan × jenis × tanggal).
--   5. Fungsi internal pengirim (hanya service_role): _motoris_punya_bon, _penerima_bon_siap,
--      _penerima_pengingat_rekap, _ringkasan_kpi_notifikasi, _klaim_notifikasi, _batal_klaim_notifikasi.
-- =============================================================

-- ---------- 1. Achievement: fungsi internal bersama ----------
-- p_hari_ini null = hari_ini_jakarta(). Tanpa cek akses: JANGAN di-grant ke authenticated.
create function public._achievement_periode(p_periode_id uuid, p_karyawan_id uuid, p_hari_ini date default null)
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
  v_hari_ini date := coalesce(p_hari_ini, public.hari_ini_jakarta());
  v_batas    date;
  v_lalu     integer := 0;
  v_maks     integer := 0;
  v_lewat    boolean := false;
  v_hari_ini_kerja boolean := false;
begin
  v_k := p_karyawan_id;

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

revoke all on function public._achievement_periode(uuid, uuid, date) from public, anon, authenticated;

-- Pembungkus untuk dashboard: cek akses sama seperti 0027, hari ini = hari_ini_jakarta().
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
  dihitung_pada      timestamptz,
  realisasi_resmi    integer,
  hari_berjalan      integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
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

  return query select * from public._achievement_periode(p_periode_id, v_k, public.hari_ini_jakarta());
end;
$$;

revoke all on function public.achievement_periode(uuid, uuid) from public, anon;
grant execute on function public.achievement_periode(uuid, uuid) to authenticated;

-- ---------- 2. Sakelar notifikasi per motoris ----------
alter table public.profiles add column notifikasi_aktif boolean not null default true;
comment on column public.profiles.notifikasi_aktif is
  'Motoris menerima notifikasi Web Push (keputusan No. 31). Diubah motoris lewat atur_notifikasi / simpan_langganan / hapus_langganan.';

create or replace function public.atur_notifikasi(p_aktif boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_aktif is null then
    raise exception 'Nilai sakelar notifikasi wajib diisi' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'motoris' and pr.status = 'aktif') then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  update public.profiles set notifikasi_aktif = p_aktif where id = auth.uid();
end;
$$;

revoke all on function public.atur_notifikasi(boolean) from public, anon;
grant execute on function public.atur_notifikasi(boolean) to authenticated;

-- ---------- 3. Langganan Web Push per perangkat ----------
create table public.push_langganan (
  id                uuid primary key default gen_random_uuid(),
  karyawan_id       uuid not null references public.profiles (id) on delete cascade,
  endpoint          text not null unique,
  p256dh            text not null,
  auth              text not null,
  user_agent        text,
  dibuat_pada       timestamptz not null default now(),
  terakhir_berhasil timestamptz,
  constraint push_langganan_endpoint_valid check (endpoint ~ '^https://' and length(endpoint) <= 2000),
  constraint push_langganan_kunci_valid check (length(p256dh) between 1 and 200 and length(auth) between 1 and 100),
  constraint push_langganan_ua_valid check (user_agent is null or length(user_agent) <= 500)
);

comment on table public.push_langganan is
  'Langganan Web Push (satu baris per perangkat/browser). Endpoint yang dibalas 404/410 dihapus server pengirim.';

create index push_langganan_karyawan_idx on public.push_langganan (karyawan_id);

alter table public.push_langganan enable row level security;

create policy push_langganan_select on public.push_langganan
  for select to authenticated
  using (karyawan_id = (select auth.uid()) or (select public.is_admin()));

create policy push_langganan_insert_milik on public.push_langganan
  for insert to authenticated
  with check (
    karyawan_id = (select auth.uid())
    and exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role = 'motoris' and pr.status = 'aktif')
  );

create policy push_langganan_delete_milik on public.push_langganan
  for delete to authenticated
  using (karyawan_id = (select auth.uid()));

-- Simpan langganan perangkat ini (upsert per endpoint) + nyalakan notifikasi.
-- Endpoint yang sudah terdaftar atas motoris lain (HP dipakai bergantian) pindah ke motoris yang login.
create or replace function public.simpan_langganan(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'motoris' and pr.status = 'aktif') then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 2000
     or coalesce(length(p_p256dh), 0) not between 1 and 200 or coalesce(length(p_auth), 0) not between 1 and 100 then
    raise exception 'Data langganan notifikasi tidak valid' using errcode = '22023';
  end if;

  insert into public.push_langganan (karyawan_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 500))
  on conflict (endpoint) do update
    set karyawan_id       = excluded.karyawan_id,
        p256dh            = excluded.p256dh,
        auth              = excluded.auth,
        user_agent        = excluded.user_agent,
        dibuat_pada       = now(),
        terakhir_berhasil = null;

  update public.profiles set notifikasi_aktif = true where id = auth.uid();
end;
$$;

-- Hapus langganan perangkat ini + matikan notifikasi motoris (semua perangkat berhenti menerima).
create or replace function public.hapus_langganan(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'motoris' and pr.status = 'aktif') then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  delete from public.push_langganan where endpoint = p_endpoint and karyawan_id = auth.uid();
  update public.profiles set notifikasi_aktif = false where id = auth.uid();
end;
$$;

revoke all on function public.simpan_langganan(text, text, text, text) from public, anon;
revoke all on function public.hapus_langganan(text) from public, anon;
grant execute on function public.simpan_langganan(text, text, text, text) to authenticated;
grant execute on function public.hapus_langganan(text) to authenticated;

-- ---------- 4. Notifikasi terkirim (klaim anti-dobel) ----------
-- Server pengirim MENGKLAIM baris ini sebelum mengirim (on conflict do nothing); bila tidak terklaim
-- dilewati; bila semua perangkat gagal, klaim dihapus agar bisa dicoba lagi. Kirim uji admin tidak dicatat.
create table public.notifikasi_terkirim (
  id            uuid primary key default gen_random_uuid(),
  karyawan_id   uuid not null references public.profiles (id) on delete cascade,
  jenis         text not null,
  tanggal       date not null,
  terkirim_pada timestamptz not null default now(),
  constraint notifikasi_terkirim_jenis_valid check (jenis in ('bon_siap', 'pengingat_rekap', 'info_kpi')),
  constraint notifikasi_terkirim_unik unique (karyawan_id, jenis, tanggal)
);

comment on table public.notifikasi_terkirim is
  'Notifikasi terjadwal yang sudah terkirim (minimal satu perangkat berhasil). Satu per karyawan × jenis × tanggal.';

create index notifikasi_terkirim_waktu_idx on public.notifikasi_terkirim (terkirim_pada desc);

alter table public.notifikasi_terkirim enable row level security;

create policy notifikasi_terkirim_select_admin on public.notifikasi_terkirim
  for select to authenticated
  using ((select public.is_admin()));

-- ---------- 5. Fungsi internal server pengirim (hanya service_role) ----------
-- Calon penerima jenis tertentu: motoris aktif, notifikasi_aktif, Σ bon awal + penambahan tanggal itu > 0,
-- belum ada klaim jenis itu tanggal itu. Sabtu/Minggu kosong (notifikasi hanya Senin–Jumat).
create or replace function public._calon_penerima_notifikasi(p_tanggal date, p_jenis text)
returns table (karyawan_id uuid, nama text)
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id, pr.nama
  from public.profiles pr
  where pr.role = 'motoris'
    and pr.status = 'aktif'
    and pr.notifikasi_aktif
    and extract(isodow from p_tanggal) < 6
    and (select coalesce(sum(m.qty), 0) from public.stok_mutasi m
         where m.karyawan_id = pr.id and m.tanggal = p_tanggal and m.jenis in ('bon_awal', 'penambahan')) > 0
    and not exists (select 1 from public.notifikasi_terkirim n
                    where n.karyawan_id = pr.id and n.jenis = p_jenis and n.tanggal = p_tanggal)
  order by pr.nama, pr.id;
$$;

-- bon_siap: semua calon penerima.
create or replace function public._penerima_bon_siap(p_tanggal date)
returns table (karyawan_id uuid, nama text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.karyawan_id, c.nama from public._calon_penerima_notifikasi(p_tanggal, 'bon_siap') c;
$$;

-- pengingat_rekap: calon penerima yang belum rekap (rekap terhapus = belum) dan setoran rokok tanggal itu
-- belum dicetak (kunci_rekap.terkunci; kunci yang sudah dibuka admin = belum dicetak).
create or replace function public._penerima_pengingat_rekap(p_tanggal date)
returns table (karyawan_id uuid, nama text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.karyawan_id, c.nama
  from public._calon_penerima_notifikasi(p_tanggal, 'pengingat_rekap') c
  where not exists (select 1 from public.rekap_harian r
                    where r.karyawan_id = c.karyawan_id and r.tanggal = p_tanggal and r.dihapus_pada is null)
    and not exists (select 1 from public.kunci_rekap k where k.tanggal = p_tanggal and k.terkunci);
$$;

-- info_kpi: calon penerima (punya bon hari itu) yang punya target di periode aktif yang memuat p_tanggal.
-- Angka dari _achievement_periode (sama dengan dashboard, keputusan No. 35) dengan hari ini = p_tanggal.
--   hari_ke     = hari berjalan, + 1 bila belum rekap p_tanggal; maksimal jumlah hari kerja periode
--   kurang      = KPI bertarget di bawah target (jauh/hampir/waktu_habis), urut persen terendah;
--                 KPI HK hanya bila waktu_habis (tidak terkejar). Elemen: kpi, realisasi, target,
--                 kebutuhan_per_hari, persen, badge.
--   jumlah_aman = KPI bertarget selain HK yang tercapai/over.
create or replace function public._ringkasan_kpi_notifikasi(p_tanggal date)
returns table (
  karyawan_id uuid,
  nama        text,
  periode_id  uuid,
  bulan       smallint,
  tahun       smallint,
  hari_ke     integer,
  hk_target   integer,
  kurang      jsonb,
  jumlah_aman integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id      uuid;
  v_bulan   smallint;
  v_tahun   smallint;
  v_mulai   date;
  v_selesai date;
  v_maks    integer;
begin
  if p_tanggal is null or extract(isodow from p_tanggal) >= 6 then
    return;
  end if;

  select pk.id, pk.bulan, pk.tahun, pk.tgl_mulai, pk.tgl_selesai
  into v_id, v_bulan, v_tahun, v_mulai, v_selesai
  from public.periode_kpi pk
  where pk.status = 'aktif' and p_tanggal between pk.tgl_mulai and pk.tgl_selesai
  order by pk.tgl_mulai
  limit 1;
  if v_id is null then
    return;
  end if;
  v_maks := public.hitung_hari_kerja(v_mulai, v_selesai);

  return query
  with calon as (
    select c.karyawan_id as k, c.nama as nm from public._calon_penerima_notifikasi(p_tanggal, 'info_kpi') c
  ), a as (
    select
      x.*,
      cl.nm,
      exists (select 1 from public.rekap_harian r
              where r.karyawan_id = x.karyawan_id and r.tanggal = p_tanggal and r.dihapus_pada is null) as sdh
    from public._achievement_periode(v_id, null, p_tanggal) x
    join calon cl on cl.k = x.karyawan_id
    where x.ada_target
  )
  select
    a.karyawan_id,
    min(a.nm),
    v_id,
    v_bulan,
    v_tahun,
    least(max(a.hari_berjalan) + case when bool_or(a.sdh) then 0 else 1 end, v_maks)::integer,
    max(a.hk_target)::integer,
    coalesce(
      jsonb_agg(jsonb_build_object(
        'kpi', a.kpi, 'realisasi', a.realisasi, 'target', a.target,
        'kebutuhan_per_hari', a.kebutuhan_per_hari, 'persen', a.persen, 'badge', a.badge
      ) order by a.persen, a.urutan)
      filter (where (a.kpi <> 'hk' and a.badge in ('jauh', 'hampir', 'waktu_habis'))
                 or (a.kpi = 'hk' and a.badge = 'waktu_habis')),
      '[]'::jsonb),
    (count(*) filter (where a.kpi <> 'hk' and a.badge in ('tercapai', 'over')))::integer
  from a
  group by a.karyawan_id
  order by min(a.nm), a.karyawan_id;
end;
$$;

-- Klaim sebelum mengirim. true = berhasil diklaim (lanjut kirim); false = sudah ada (lewati).
create or replace function public._catat_terkirim(p_karyawan_id uuid, p_jenis text, p_tanggal date)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifikasi_terkirim (karyawan_id, jenis, tanggal)
  values (p_karyawan_id, p_jenis, p_tanggal)
  on conflict (karyawan_id, jenis, tanggal) do nothing;
  return found;
end;
$$;

-- Lepas klaim bila semua perangkat motoris gagal menerima.
create or replace function public._batal_terkirim(p_karyawan_id uuid, p_jenis text, p_tanggal date)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notifikasi_terkirim
  where karyawan_id = p_karyawan_id and jenis = p_jenis and tanggal = p_tanggal;
$$;

revoke all on function public._calon_penerima_notifikasi(date, text) from public, anon, authenticated;
revoke all on function public._penerima_bon_siap(date) from public, anon, authenticated;
revoke all on function public._penerima_pengingat_rekap(date) from public, anon, authenticated;
revoke all on function public._ringkasan_kpi_notifikasi(date) from public, anon, authenticated;
revoke all on function public._catat_terkirim(uuid, text, date) from public, anon, authenticated;
revoke all on function public._batal_terkirim(uuid, text, date) from public, anon, authenticated;
grant execute on function public._penerima_bon_siap(date) to service_role;
grant execute on function public._penerima_pengingat_rekap(date) to service_role;
grant execute on function public._ringkasan_kpi_notifikasi(date) to service_role;
grant execute on function public._catat_terkirim(uuid, text, date) to service_role;
grant execute on function public._batal_terkirim(uuid, text, date) to service_role;
