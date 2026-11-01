-- =============================================================
-- 0020_insentif.sql
-- Modul 4.12 — insentif per motoris per periode KPI:
--   - _komponen_insentif (internal): 7 komponen dari realisasi + target + aturan efektif
--   - generate_insentif: buat yang belum ada; timpa yang belum dibayar bila diminta
--   - tandai_insentif_dibayar (banyak sekaligus), batal_dibayar, hapus_insentif (soft delete)
--   - insentif_kedaluwarsa + v_insentif: penanda "Realisasi berubah, generate ulang"
-- Rumus: status realisasi lolos → KPI k dapat nominal aturan efektif bila target k > 0 dan
-- realisasi k ≥ target k (HK: hk_aktual vs target hk); gugur / target_tidak_ada → semua 0.
-- Keputusan: No. 5, 18, 24, 28.
-- =============================================================

comment on table public.insentif is
  'Dibuat lewat generate_insentif dari realisasi_kpi + aturan efektif (aturan periode menimpa default per KPI). status_kpi = status realisasi saat generate. Tidak dihapus permanen (dihapus_pada).';

-- ---------- Komponen insentif (internal) ----------
-- Hasil: {status_kpi, ec_p1, ec_p2, ec_gdp, omset, call, kopi, hk, total}; null bila tidak ada baris realisasi.
create or replace function public._komponen_insentif(p_periode_id uuid, p_karyawan_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_r     public.realisasi_kpi;
  v_t     public.target_kpi;
  v_kpi   public.kode_kpi;
  v_tg    numeric;
  v_rl    numeric;
  v_nom   bigint;
  v_hasil jsonb;
  v_total bigint := 0;
begin
  select * into v_r from public.realisasi_kpi where periode_id = p_periode_id and karyawan_id = p_karyawan_id;
  if not found then
    return null;
  end if;
  select * into v_t from public.target_kpi
  where periode_id = p_periode_id and karyawan_id = p_karyawan_id and dihapus_pada is null;

  v_hasil := jsonb_build_object('status_kpi', v_r.status_kpi);
  foreach v_kpi in array enum_range(null::public.kode_kpi) loop
    v_nom := 0;
    if v_r.status_kpi = 'lolos' and v_t.id is not null then
      v_tg := case v_kpi
        when 'ec_p1' then v_t.ec_p1 when 'ec_p2' then v_t.ec_p2 when 'ec_gdp' then v_t.ec_gdp
        when 'omset' then v_t.omset when 'call' then v_t.call when 'kopi' then v_t.kopi
        when 'hk' then v_t.hk end;
      v_rl := case v_kpi
        when 'ec_p1' then v_r.ec_p1 when 'ec_p2' then v_r.ec_p2 when 'ec_gdp' then v_r.ec_gdp
        when 'omset' then v_r.omset when 'call' then v_r.call when 'kopi' then v_r.kopi
        when 'hk' then v_r.hk_aktual end;
      if coalesce(v_tg, 0) > 0 and v_rl >= v_tg then
        v_nom := coalesce(
          (select a.nominal from public.aturan_insentif a where a.periode_id = p_periode_id and a.kpi = v_kpi),
          (select a.nominal from public.aturan_insentif a where a.periode_id is null and a.kpi = v_kpi),
          0);
      end if;
    end if;
    v_hasil := v_hasil || jsonb_build_object(v_kpi::text, v_nom);
    v_total := v_total + v_nom;
  end loop;

  return v_hasil || jsonb_build_object('total', v_total);
end;
$$;

revoke all on function public._komponen_insentif(uuid, uuid) from public, anon, authenticated;

-- ---------- Penanda kedaluwarsa ----------
-- Belum dibayar dan hasil generate sekarang berbeda dari yang tersimpan: baris realisasi sudah tidak ada,
-- status realisasi berubah, atau salah satu komponen berubah (realisasi/target/aturan berubah).
-- Hanya menjawab untuk admin atau pemilik baris (dipakai v_insentif yang security_invoker).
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
  if p_i.status_bayar = 'sudah' or p_i.dihapus_pada is not null then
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
  'Insentif aktif + periode + penanda kedaluwarsa (belum dibayar & hasil generate sekarang berbeda) + status slip pemakai. RLS insentif berlaku: motoris hanya miliknya.';

-- Slip final/dibayar yang memakai insentif ini (label untuk pesan galat); null bila tidak ada.
create or replace function public._slip_pemakai_insentif(p_insentif_id uuid, p_semua_status boolean)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.label_periode(s.bulan, s.tahun) || ' (' || s.status || ')'
  from public.slip_gaji s
  where s.insentif_id = p_insentif_id and s.dihapus_pada is null
    and (p_semua_status or s.status in ('final', 'dibayar'))
  limit 1;
$$;

revoke all on function public._slip_pemakai_insentif(uuid, boolean) from public, anon, authenticated;

-- ---------- Generate ----------
-- Peserta: motoris yang punya baris realisasi di periode (semua, atau satu bila p_karyawan_id diisi).
-- Belum ada → dibuat. Ada & belum dibayar → dilewati, kecuali p_timpa (diperbarui di tempat, id tetap).
-- Sudah dibayar atau dipakai slip final/dibayar → selalu dilewati.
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
    elsif not coalesce(p_timpa, false) or v_lama.status_bayar = 'sudah'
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

-- ---------- Tandai dibayar (semua atau tidak sama sekali) ----------
create or replace function public.tandai_insentif_dibayar(p_ids uuid[], p_tanggal date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_i     public.insentif;
  v_p     public.periode_kpi;
  v_nama  text;
  v_n     integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) = 0 then
    raise exception 'Pilih minimal satu insentif' using errcode = 'P0001';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal bayar wajib diisi' using errcode = 'P0001';
  end if;
  if p_tanggal > public.hari_ini_jakarta() then
    raise exception 'Tanggal bayar tidak boleh di masa depan' using errcode = 'P0001';
  end if;

  for v_id in select distinct x from unnest(p_ids) x where x is not null order by 1 loop
    select * into v_i from public.insentif where id = v_id and dihapus_pada is null for update;
    if not found then
      raise exception 'Insentif tidak ditemukan' using errcode = 'P0002';
    end if;
    select * into v_p from public.periode_kpi where id = v_i.periode_id;
    select nama into v_nama from public.profiles where id = v_i.karyawan_id;
    if v_i.status_bayar = 'sudah' then
      raise exception 'Insentif % % sudah dibayar', v_nama, public.label_periode(v_p.bulan, v_p.tahun) using errcode = 'P0001';
    end if;
    if v_p.tgl_selesai >= public.hari_ini_jakarta() then
      raise exception 'Periode % belum selesai; insentif belum bisa dibayar', public.label_periode(v_p.bulan, v_p.tahun)
        using errcode = 'P0001';
    end if;
    if public.insentif_kedaluwarsa(v_i) then
      raise exception 'Realisasi % % berubah, generate ulang dulu', v_nama, public.label_periode(v_p.bulan, v_p.tahun)
        using errcode = 'P0001';
    end if;
    update public.insentif set status_bayar = 'sudah', dibayar_pada = p_tanggal where id = v_id;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Pilih minimal satu insentif' using errcode = 'P0001';
  end if;
  return v_n;
end;
$$;

revoke all on function public.tandai_insentif_dibayar(uuid[], date) from public, anon;
grant execute on function public.tandai_insentif_dibayar(uuid[], date) to authenticated;

-- ---------- Batal dibayar ----------
create or replace function public.batal_dibayar(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i    public.insentif;
  v_slip text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);

  select * into v_i from public.insentif where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Insentif tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_i.status_bayar = 'belum' then
    raise exception 'Insentif ini belum dibayar' using errcode = 'P0001';
  end if;
  v_slip := public._slip_pemakai_insentif(p_id, false);
  if v_slip is not null then
    raise exception 'Insentif sudah dipakai slip gaji %; ubah slip dulu', v_slip using errcode = 'P0001';
  end if;

  update public.insentif set status_bayar = 'belum', dibayar_pada = null where id = p_id;
end;
$$;

revoke all on function public.batal_dibayar(uuid, text) from public, anon;
grant execute on function public.batal_dibayar(uuid, text) to authenticated;

-- ---------- Hapus (soft delete) ----------
create or replace function public.hapus_insentif(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i    public.insentif;
  v_slip text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);

  select * into v_i from public.insentif where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Insentif tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_i.status_bayar = 'sudah' then
    raise exception 'Insentif yang sudah dibayar tidak bisa dihapus; batalkan pembayaran dulu' using errcode = 'P0001';
  end if;
  v_slip := public._slip_pemakai_insentif(p_id, true);
  if v_slip is not null then
    raise exception 'Insentif dipakai slip gaji %; hapus atau ubah slip dulu', v_slip using errcode = 'P0001';
  end if;

  update public.insentif set dihapus_pada = now() where id = p_id;
end;
$$;

revoke all on function public.hapus_insentif(uuid, text) from public, anon;
grant execute on function public.hapus_insentif(uuid, text) to authenticated;
