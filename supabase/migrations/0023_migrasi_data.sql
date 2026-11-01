-- =============================================================
-- 0023_migrasi_data.sql
-- Migrasi data v1.3 (PRD §7, Langkah 16):
--   - insentif.sumber, slip_gaji.sumber ('sistem' | 'migrasi'): arsip dari sheet diimpor apa adanya
--   - arsip hanya-baca (trigger): nilai tidak bisa diubah/dihapus; insentif arsip yang BELUM dibayar
--     (September 2026) hanya bisa dibayar/dibatalkan lewat slip gaji sistem baru
--   - insentif_kedaluwarsa, generate_insentif, _peringatan_slip melewati arsip
--   - migrasi_baris: daftar baris yang dibuat skrip migrasi (untuk --timpa & hapus_migrasi.sql)
-- Pintas penjaga hanya untuk koneksi DB langsung (bukan lewat API): app.migrasi = 'impor' | 'hapus'.
-- =============================================================

alter table public.insentif
  add column sumber text not null default 'sistem' check (sumber in ('sistem', 'migrasi'));
alter table public.slip_gaji
  add column sumber text not null default 'sistem' check (sumber in ('sistem', 'migrasi'));

comment on column public.insentif.sumber  is 'sistem = dihitung aplikasi; migrasi = arsip v1.3 dari sheet (nilai apa adanya, hanya-baca).';
comment on column public.slip_gaji.sumber is 'sistem = dibuat aplikasi; migrasi = arsip v1.3 dari sheet (nilai apa adanya, tanpa PDF, hanya-baca).';

-- ---------- Daftar baris hasil migrasi ----------
create table public.migrasi_baris (
  tabel       text not null,
  baris_id    uuid not null,
  dibuat_pada timestamptz not null default now(),
  primary key (tabel, baris_id)
);

comment on table public.migrasi_baris is 'Baris yang dibuat skrip migrasi v1.3 (scripts/migrasi). Dipakai --timpa dan hapus_migrasi.sql.';

alter table public.migrasi_baris enable row level security;

create policy migrasi_baris_select_admin on public.migrasi_baris
  for select to authenticated using ((select public.is_admin()));

-- ---------- Penjaga arsip ----------
-- Pintas hanya dari koneksi DB langsung (skrip migrasi), tidak pernah lewat PostgREST (session_user authenticator).
create or replace function public._pintas_migrasi()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.migrasi', true), '') in ('impor', 'hapus')
     and session_user::text <> 'authenticator';
$$;

revoke all on function public._pintas_migrasi() from public, anon, authenticated;

create or replace function public._jaga_arsip_insentif()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public._pintas_migrasi() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' then
    if new.sumber = 'migrasi' then
      raise exception 'Insentif arsip v1.3 hanya dibuat oleh skrip migrasi' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.sumber <> 'migrasi' then
    if tg_op = 'UPDATE' and new.sumber <> old.sumber then
      raise exception 'Sumber insentif tidak bisa diubah' using errcode = 'P0001';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Insentif arsip v1.3 tidak bisa dihapus' using errcode = 'P0001';
  end if;
  if (new.periode_id, new.karyawan_id, new.status_kpi, new.insentif_ec_p1, new.insentif_ec_p2, new.insentif_ec_gdp,
      new.insentif_omset, new.insentif_call, new.insentif_kopi, new.insentif_hk, new.total, new.dihapus_pada, new.sumber)
     is distinct from
     (old.periode_id, old.karyawan_id, old.status_kpi, old.insentif_ec_p1, old.insentif_ec_p2, old.insentif_ec_gdp,
      old.insentif_omset, old.insentif_call, old.insentif_kopi, old.insentif_hk, old.total, old.dihapus_pada, old.sumber) then
    raise exception 'Insentif arsip v1.3 hanya-baca' using errcode = 'P0001';
  end if;
  -- Status bayar arsip hanya berubah lewat slip gaji sistem baru (tandai_slip_dibayar / batal_slip_dibayar).
  if (new.status_bayar, new.dibayar_pada, new.dibayar_lewat_slip_id)
     is distinct from (old.status_bayar, old.dibayar_pada, old.dibayar_lewat_slip_id)
     and not exists (
       select 1 from public.slip_gaji s
       where s.id = coalesce(new.dibayar_lewat_slip_id, old.dibayar_lewat_slip_id) and s.sumber = 'sistem') then
    raise exception 'Insentif arsip v1.3 hanya bisa dibayar lewat slip gaji' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public._jaga_arsip_insentif() from public, anon, authenticated;

create trigger insentif_jaga_arsip
  before insert or update or delete on public.insentif
  for each row execute function public._jaga_arsip_insentif();

create or replace function public._jaga_arsip_slip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public._pintas_migrasi() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' then
    if new.sumber = 'migrasi' then
      raise exception 'Slip arsip v1.3 hanya dibuat oleh skrip migrasi' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.sumber = 'migrasi' then
    raise exception 'Slip arsip v1.3 hanya-baca (tanpa PDF)' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.sumber <> old.sumber then
    raise exception 'Sumber slip tidak bisa diubah' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public._jaga_arsip_slip() from public, anon, authenticated;

create trigger slip_gaji_jaga_arsip
  before insert or update or delete on public.slip_gaji
  for each row execute function public._jaga_arsip_slip();

-- ---------- Kedaluwarsa: arsip tidak pernah kedaluwarsa ----------
create or replace function public.insentif_kedaluwarsa(p_i public.insentif)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not (public.is_admin() or p_i.karyawan_id = auth.uid()) then
    return null;
  end if;
  -- Arsip v1.3: nilai dari sheet, tidak dibandingkan dengan aturan baru.
  if p_i.status_bayar = 'sudah' or p_i.dihapus_pada is not null or p_i.sumber = 'migrasi' then
    return false;
  end if;
  v := public._komponen_insentif(p_i.periode_id, p_i.karyawan_id);
  if v is null then
    return true;
  end if;
  return (v ->> 'status_kpi') <> p_i.status_kpi::text
      or (v ->> 'ec_p1')::bigint  <> p_i.insentif_ec_p1
      or (v ->> 'ec_p2')::bigint  <> p_i.insentif_ec_p2
      or (v ->> 'ec_gdp')::bigint <> p_i.insentif_ec_gdp
      or (v ->> 'omset')::bigint  <> p_i.insentif_omset
      or (v ->> 'call')::bigint   <> p_i.insentif_call
      or (v ->> 'kopi')::bigint   <> p_i.insentif_kopi
      or (v ->> 'hk')::bigint     <> p_i.insentif_hk;
end;
$$;

revoke all on function public.insentif_kedaluwarsa(public.insentif) from public, anon;
grant execute on function public.insentif_kedaluwarsa(public.insentif) to authenticated;

-- ---------- Generate insentif: arsip dilewati ----------
-- Peserta: motoris yang punya baris realisasi di periode (semua, atau satu bila p_karyawan_id diisi).
-- Belum ada → dibuat. Ada & belum dibayar → dilewati, kecuali p_timpa (diperbarui di tempat, id tetap).
-- Sudah dibayar, dipakai slip final/dibayar, atau arsip migrasi v1.3 → selalu dilewati.
-- Boleh untuk periode aktif, nonaktif, maupun ditutup (hanya membaca realisasi).
create or replace function public.generate_insentif(p_periode_id uuid, p_karyawan_id uuid default null, p_timpa boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periode public.periode_kpi;
  v_k       uuid;
  v         jsonb;
  v_lama    public.insentif;
  v_dibuat  integer := 0;
  v_ditimpa integer := 0;
  v_lewat   integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v_periode from public.periode_kpi where id = p_periode_id;
  if not found then
    raise exception 'Periode tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_karyawan_id is not null
     and not exists (select 1 from public.realisasi_kpi where periode_id = p_periode_id and karyawan_id = p_karyawan_id) then
    raise exception 'Karyawan ini belum punya realisasi di periode %', public.label_periode(v_periode.bulan, v_periode.tahun)
      using errcode = 'P0002';
  end if;

  -- Generate bersamaan untuk periode yang sama diantrikan (cegah insert dobel).
  perform pg_advisory_xact_lock(hashtext('generate_insentif:' || p_periode_id::text));

  for v_k in
    select z.karyawan_id
    from public.realisasi_kpi z
    join public.profiles p on p.id = z.karyawan_id and p.role = 'motoris'
    where z.periode_id = p_periode_id and (p_karyawan_id is null or z.karyawan_id = p_karyawan_id)
    order by 1
  loop
    v := public._komponen_insentif(p_periode_id, v_k);
    select * into v_lama from public.insentif
    where periode_id = p_periode_id and karyawan_id = v_k and dihapus_pada is null
    for update;

    if not found then
      insert into public.insentif (
        periode_id, karyawan_id, status_kpi, insentif_ec_p1, insentif_ec_p2, insentif_ec_gdp,
        insentif_omset, insentif_call, insentif_kopi, insentif_hk, total
      ) values (
        p_periode_id, v_k, (v ->> 'status_kpi')::public.status_kpi, (v ->> 'ec_p1')::bigint, (v ->> 'ec_p2')::bigint,
        (v ->> 'ec_gdp')::bigint, (v ->> 'omset')::bigint, (v ->> 'call')::bigint, (v ->> 'kopi')::bigint,
        (v ->> 'hk')::bigint, (v ->> 'total')::bigint
      );
      v_dibuat := v_dibuat + 1;
    elsif not coalesce(p_timpa, false) or v_lama.status_bayar = 'sudah' or v_lama.sumber = 'migrasi'
          or public._slip_pemakai_insentif(v_lama.id, false) is not null then
      v_lewat := v_lewat + 1;
    else
      update public.insentif set
        status_kpi      = (v ->> 'status_kpi')::public.status_kpi,
        insentif_ec_p1  = (v ->> 'ec_p1')::bigint,
        insentif_ec_p2  = (v ->> 'ec_p2')::bigint,
        insentif_ec_gdp = (v ->> 'ec_gdp')::bigint,
        insentif_omset  = (v ->> 'omset')::bigint,
        insentif_call   = (v ->> 'call')::bigint,
        insentif_kopi   = (v ->> 'kopi')::bigint,
        insentif_hk     = (v ->> 'hk')::bigint,
        total           = (v ->> 'total')::bigint
      where id = v_lama.id;
      v_ditimpa := v_ditimpa + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'dibuat', v_dibuat,
    'ditimpa', v_ditimpa,
    'dilewati', v_lewat,
    'peringatan', case when v_periode.tgl_selesai >= public.hari_ini_jakarta()
                       then 'Periode belum selesai, insentif bisa berubah' end);
end;
$$;

revoke all on function public.generate_insentif(uuid, uuid, boolean) from public, anon;
grant execute on function public.generate_insentif(uuid, uuid, boolean) to authenticated;

-- ---------- Peringatan slip: arsip tanpa peringatan ----------
create or replace function public._peringatan_slip(p_s public.slip_gaji)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pg    public.periode_gaji;
  v_i     public.insentif;
  v_bl    record;
  v_label text;
  v_hk    integer;
  v_hasil text[] := '{}';
begin
  if not public.is_admin() or p_s.dihapus_pada is not null then
    return null;
  end if;
  -- Arsip v1.3: angka dari sheet, tidak dibandingkan dengan rekap/insentif sistem baru.
  if p_s.sumber = 'migrasi' then
    return '{}';
  end if;
  select * into v_pg from public.periode_gaji where id = p_s.periode_gaji_id;
  select * into v_bl from public._bulan_lalu(p_s.bulan, p_s.tahun);
  v_label := public.label_periode(v_bl.bulan, v_bl.tahun);

  if p_s.status in ('draft', 'final') then
    v_i := public._insentif_slip(p_s.karyawan_id, p_s.bulan, p_s.tahun);
    if v_i.id is null then
      if public._ada_realisasi_bulan_lalu(p_s.karyawan_id, p_s.bulan, p_s.tahun) then
        v_hasil := v_hasil || format('Insentif %s belum digenerate', v_label);
      end if;
    elsif v_i.status_bayar = 'sudah' and v_i.dibayar_lewat_slip_id is distinct from p_s.id then
      v_hasil := v_hasil || format('Insentif %s sudah dibayar terpisah tanggal %s', v_label,
        extract(day from v_i.dibayar_pada)::integer || ' '
        || public.label_periode(extract(month from v_i.dibayar_pada)::integer, extract(year from v_i.dibayar_pada)::integer));
    elsif public.insentif_kedaluwarsa(v_i) then
      v_hasil := v_hasil || format('Insentif %s kedaluwarsa, generate ulang', v_label);
    end if;
    if p_s.status = 'draft' and p_s.insentif <> public._nilai_insentif_slip(v_i, p_s.id) then
      v_hasil := v_hasil || 'Nilai insentif berubah; angka diperbarui saat disimpan ulang atau difinalkan'::text;
    end if;
  end if;

  v_hk := public._hk_rekap(p_s.karyawan_id, v_pg.tgl_mulai, v_pg.tgl_selesai);
  if p_s.status = 'draft' and ((p_s.hk_target_manual and p_s.hk_target <> v_pg.hk_target)
                               or (p_s.hk_aktual_manual and p_s.hk_aktual <> v_hk)) then
    v_hasil := v_hasil || 'HK diubah manual, periode gaji berubah — periksa'::text;
  end if;
  if not p_s.hk_aktual_manual and p_s.hk_aktual <> v_hk then
    v_hasil := v_hasil || case when p_s.status = 'draft'
      then format('HK aktual rekap sekarang %s; angka diperbarui saat disimpan ulang atau difinalkan', v_hk)
      else format('Rekap berubah setelah final: HK aktual rekap sekarang %s', v_hk) end;
  end if;
  if p_s.diterima < 0 then
    v_hasil := v_hasil || 'Total diterima negatif'::text;
  end if;
  return v_hasil;
end;
$$;

revoke all on function public._peringatan_slip(public.slip_gaji) from public, anon;
grant execute on function public._peringatan_slip(public.slip_gaji) to authenticated;

-- ---------- View: tambah kolom sumber (i.* / s.* dibuat ulang) ----------
drop view public.v_insentif;
create view public.v_insentif
with (security_invoker = true) as
select
  i.*,
  pk.bulan,
  pk.tahun,
  pk.tgl_mulai,
  pk.tgl_selesai,
  pk.status as status_periode,
  pk.tgl_selesai < public.hari_ini_jakarta() as periode_selesai,
  z.status_kpi as status_kpi_sekarang,
  public.insentif_kedaluwarsa(i) as kedaluwarsa,
  (select s.status from public.slip_gaji s where s.insentif_id = i.id and s.dihapus_pada is null) as status_slip
from public.insentif i
join public.periode_kpi pk on pk.id = i.periode_id
left join public.realisasi_kpi z on z.periode_id = i.periode_id and z.karyawan_id = i.karyawan_id
where i.dihapus_pada is null;

comment on view public.v_insentif is
  'Insentif aktif + periode + penanda kedaluwarsa (belum dibayar & hasil generate sekarang berbeda; arsip v1.3 tidak pernah) + status slip pemakai. RLS insentif berlaku: motoris hanya miliknya.';

drop view public.v_slip_gaji;
create view public.v_slip_gaji
with (security_invoker = true) as
select
  s.*,
  public.nomor_slip(s.bulan, s.tahun, s.nomor) as nomor_slip,
  p.nama,
  p.id_karyawan,
  p.jabatan,
  p.dso,
  p.bank,
  p.status as status_karyawan,
  pg.tgl_mulai,
  pg.tgl_selesai,
  pg.tanggal_bayar,
  pg.hk_target as hk_target_periode,
  pm.persen_bpjs_tk,
  pm.persen_bpjs_kes,
  public._peringatan_slip(s) as peringatan
from public.slip_gaji s
join public.profiles p on p.id = s.karyawan_id
join public.periode_gaji pg on pg.id = s.periode_gaji_id
left join public.parameter_gaji pm on pm.id = s.parameter_gaji_id
where s.dihapus_pada is null;

comment on view public.v_slip_gaji is
  'Slip aktif + karyawan + periode gaji + nomor slip + persen BPJS (admin) + peringatan (admin). RLS slip_gaji berlaku: motoris hanya slip miliknya yang dibayar.';
