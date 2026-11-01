-- =============================================================
-- 0022_laporan_setoran.sql
-- Laporan & export (4.16), cetak stok (4.7c), keputusan No. 20 & 25:
--   - kunci_rekap: tanggal terkunci setelah cetak setoran rokok; dibuka admin dengan alasan
--   - cetak_setoran: riwayat cetak (snapshot angka + baris), tidak ditimpa
--   - _hitung_setoran / pratinjau_setoran / catat_cetak_setoran / ambil_cetak_setoran / info_setoran
--   - buka_kunci_rekap, status_kunci_rekap; simpan_rekap_harian (motoris) menolak tanggal terkunci
--   - data_cetak_stok (flat × jumlah motoris di-generate; produk tanpa bon awal di bawah)
--   - data_rekap_harian (per tanggal kerja × motoris × produk aktif)
-- Semua angka dihitung di sini; halaman hanya menampilkan.
-- =============================================================

-- ---------- Kunci rekap per tanggal (keputusan No. 25) ----------
create table public.kunci_rekap (
  tanggal      date primary key,
  terkunci     boolean not null default true,
  dikunci_pada timestamptz not null default now(),
  dikunci_oleh uuid references public.profiles (id) default auth.uid(),
  dibuka_pada  timestamptz,
  dibuka_oleh  uuid references public.profiles (id),
  alasan_buka  text
);

comment on table public.kunci_rekap is
  'Tanggal yang rekap motorisnya terkunci karena setoran rokok sudah dicetak (keputusan No. 25). Ditulis lewat fungsi.';

alter table public.kunci_rekap enable row level security;

create policy kunci_rekap_select_admin on public.kunci_rekap
  for select to authenticated
  using ((select public.is_admin()));

create trigger kunci_rekap_audit
  after insert or update or delete on public.kunci_rekap
  for each row execute function public.catat_audit();

-- ---------- Riwayat cetak setoran ----------
create table public.cetak_setoran (
  id              uuid primary key default gen_random_uuid(),
  urut            bigint generated always as identity unique,
  tanggal         date not null,
  jenis           text not null check (jenis in ('rokok', 'kopi')),
  dicetak_oleh    uuid references public.profiles (id) default auth.uid(),
  dicetak_pada    timestamptz not null default now(),
  uang_logam      bigint not null default 0 check (uang_logam >= 0),
  pecahan         jsonb  not null default '{}'::jsonb,
  sub_total       bigint not null,
  total_transfer  bigint not null,
  net_setoran     bigint not null,
  total_biaya     bigint not null,
  jumlah_fisik    bigint not null,
  uang_kertas     bigint not null,
  total_pecahan   bigint not null,
  selisih_pecahan bigint not null,
  baris           jsonb  not null default '[]'::jsonb,
  nama_pgl        text
);

comment on table public.cetak_setoran is
  'Riwayat cetak Setoran Harian Kanvas (rokok/kopi). Satu baris per cetak; cetak ulang menambah baris baru. Snapshot angka & baris agar cetakan lama bisa dilihat lagi persis.';

create index cetak_setoran_tanggal_idx on public.cetak_setoran (tanggal, jenis, urut desc);

alter table public.cetak_setoran enable row level security;

create policy cetak_setoran_select_admin on public.cetak_setoran
  for select to authenticated
  using ((select public.is_admin()));

create trigger cetak_setoran_audit
  after insert or update or delete on public.cetak_setoran
  for each row execute function public.catat_audit();

-- Audit: record_id kunci_rekap = tanggal (tabel tanpa kolom id). Selain itu sama dengan 0016.
create or replace function public.catat_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lama jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_baru jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row  jsonb := coalesce(v_baru, v_lama);
begin
  -- Update tanpa perubahan nilai tidak dicatat.
  if tg_op = 'UPDATE' and v_lama = v_baru then
    return null;
  end if;

  -- Rekap & stok: hanya perubahan oleh admin (input harian motoris tidak dicatat).
  if tg_table_name in ('rekap_harian', 'rekap_harian_item', 'stok_mutasi', 'bon_stok_harian')
     and not public.is_admin() then
    return null;
  end if;

  -- Realisasi: hanya yang menyangkut override manual (hitung ulang otomatis tidak dicatat).
  if tg_table_name = 'realisasi_kpi'
     and not coalesce((v_baru ->> 'is_override')::boolean, false)
     and not coalesce((v_lama ->> 'is_override')::boolean, false) then
    return null;
  end if;

  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh)
  values (
    tg_table_name,
    coalesce(
      v_row ->> 'id',
      case when tg_table_name = 'bon_stok_harian'
           then (v_row ->> 'tanggal') || ':' || (v_row ->> 'produk_id')
           when tg_table_name = 'kunci_rekap'
           then v_row ->> 'tanggal'
           else (v_row ->> 'rekap_id') || ':' || (v_row ->> 'produk_id') end
    ),
    tg_op,
    v_lama,
    v_baru,
    nullif(current_setting('app.alasan', true), ''),
    auth.uid()
  );
  return null;
end;
$$;

revoke all on function public.catat_audit() from public, anon, authenticated;

-- Kunci transaksi per tanggal rekap: cetak setoran rokok (eksklusif) vs simpan rekap motoris (shared),
-- agar rekap yang sedang disimpan tidak lolos dari angka cetakan atau dari penguncian.
create or replace function public._kunci_tanggal_rekap(p_tanggal date, p_eksklusif boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_eksklusif then
    perform pg_advisory_xact_lock(hashtextextended('kunci_rekap:' || p_tanggal::text, 0));
  else
    perform pg_advisory_xact_lock_shared(hashtextextended('kunci_rekap:' || p_tanggal::text, 0));
  end if;
end;
$$;

revoke all on function public._kunci_tanggal_rekap(date, boolean) from public, anon, authenticated;

-- ---------- Status kunci (form rekap motoris & admin) ----------
create or replace function public.status_kunci_rekap(p_tanggal date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tanggal date := coalesce(p_tanggal, public.hari_ini_jakarta());
  v public.kunci_rekap;
begin
  if not (public.is_admin() or public.is_pengguna_aktif()) then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v from public.kunci_rekap where tanggal = v_tanggal;
  return jsonb_build_object(
    'tanggal', v_tanggal,
    'terkunci', coalesce(v.terkunci, false),
    'dikunci_pada', case when v.terkunci then v.dikunci_pada end
  );
end;
$$;

revoke all on function public.status_kunci_rekap(date) from public, anon;
grant execute on function public.status_kunci_rekap(date) to authenticated;

-- ---------- Wrapper motoris: tolak tanggal terkunci (keputusan No. 25) ----------
create or replace function public.simpan_rekap_harian(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tanggal date := public.hari_ini_jakarta();
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'motoris' and status = 'aktif') then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._kunci_tanggal_rekap(v_tanggal, false);
  if exists (select 1 from public.kunci_rekap where tanggal = v_tanggal and terkunci) then
    raise exception 'Setoran hari ini sudah dicetak admin, hubungi admin untuk perubahan' using errcode = 'P0001';
  end if;
  return public._simpan_rekap(auth.uid(), v_tanggal, p_data);
end;
$$;

revoke all on function public.simpan_rekap_harian(jsonb) from public, anon;
grant execute on function public.simpan_rekap_harian(jsonb) to authenticated;

-- ---------- Buka kunci ----------
create or replace function public.buka_kunci_rekap(p_tanggal date, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alasan text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  v_alasan := public.alasan_wajib(p_alasan);
  perform set_config('app.alasan', v_alasan, true);
  update public.kunci_rekap set
    terkunci = false, dibuka_pada = now(), dibuka_oleh = auth.uid(), alasan_buka = v_alasan
  where tanggal = p_tanggal and terkunci;
  if not found then
    raise exception 'Rekap tanggal ini tidak sedang terkunci' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.buka_kunci_rekap(date, text) from public, anon;
grant execute on function public.buka_kunci_rekap(date, text) to authenticated;

-- ---------- Hitung setoran ----------
-- Baris = motoris aktif ∪ motoris yang punya rekap (tidak terhapus) tanggal itu, urut nama.
-- Rokok: nominal = Σ QTY × harga snapshot produk rokok; transfer & biaya dari rekap.
-- Kopi : nominal = setoran tunai Gonusa; transfer & biaya 0 (Net Setoran = Sub Total).
create or replace function public._hitung_setoran(p_tanggal date, p_jenis text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_baris    jsonb;
  v_sub      bigint;
  v_transfer bigint;
  v_biaya    bigint;
begin
  if p_jenis is null or p_jenis not in ('rokok', 'kopi') then
    raise exception 'Jenis setoran tidak valid' using errcode = 'P0001';
  end if;

  with r as (
    select t.karyawan_id, t.total_nominal_rokok, t.tunai_gonusa, t.transfer, t.biaya
    from public.v_rekap_harian_total t
    where t.tanggal = p_tanggal
  ),
  b as (
    select p.id as karyawan_id, p.id_karyawan, p.nama, (r.karyawan_id is not null) as ada_rekap,
      case when p_jenis = 'rokok' then coalesce(r.total_nominal_rokok, 0) else coalesce(r.tunai_gonusa, 0) end::bigint as nominal,
      case when p_jenis = 'rokok' then coalesce(r.transfer, 0) else 0 end::bigint as transfer,
      case when p_jenis = 'rokok' then coalesce(r.biaya, 0) else 0 end::bigint as biaya
    from public.profiles p
    left join r on r.karyawan_id = p.id
    where p.role = 'motoris' and (p.status = 'aktif' or r.karyawan_id is not null)
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'no', n, 'karyawan_id', karyawan_id, 'id_karyawan', id_karyawan, 'nama', nama, 'ada_rekap', ada_rekap,
      'nominal', nominal, 'transfer', transfer, 'biaya', biaya) order by n), '[]'::jsonb),
    coalesce(sum(nominal), 0), coalesce(sum(transfer), 0), coalesce(sum(biaya), 0)
  into v_baris, v_sub, v_transfer, v_biaya
  from (select b.*, row_number() over (order by b.nama, b.id_karyawan, b.karyawan_id) as n from b) x;

  return jsonb_build_object(
    'tanggal',        p_tanggal,
    'jenis',          p_jenis,
    'baris',          v_baris,
    'sub_total',      v_sub,
    'total_transfer', v_transfer,
    'net_setoran',    v_sub - v_transfer,
    'total_biaya',    v_biaya,
    'jumlah_fisik',   v_sub - v_transfer - v_biaya
  );
end;
$$;

revoke all on function public._hitung_setoran(date, text) from public, anon, authenticated;

-- Pembanding "rekap berubah setelah dicetak": total + baris motoris yang punya rekap.
create or replace function public._sidik_setoran(p_data jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'sub_total',      p_data -> 'sub_total',
    'total_transfer', p_data -> 'total_transfer',
    'total_biaya',    p_data -> 'total_biaya',
    'baris', coalesce((
      select jsonb_agg(jsonb_build_object(
        'k', e ->> 'karyawan_id', 'n', e -> 'nominal', 't', e -> 'transfer', 'b', e -> 'biaya'
      ) order by e ->> 'karyawan_id')
      from jsonb_array_elements(p_data -> 'baris') e
      where (e ->> 'ada_rekap')::boolean
    ), '[]'::jsonb)
  );
$$;

revoke all on function public._sidik_setoran(jsonb) from public, anon, authenticated;

-- Pecahan uang kertas: {"100000": Rp, "50000": Rp}; Rp bilangan bulat ≥ 0 kelipatan nominal.
create or replace function public._pecahan_valid(p_pecahan jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_kunci text;
  v_rp    bigint;
  v_hasil jsonb := '{}'::jsonb;
begin
  if p_pecahan is null or jsonb_typeof(p_pecahan) = 'null' then
    return v_hasil;
  end if;
  if jsonb_typeof(p_pecahan) <> 'object' then
    raise exception 'Rincian pecahan tidak valid' using errcode = 'P0001';
  end if;
  for v_kunci in select jsonb_object_keys(p_pecahan) loop
    if v_kunci not in ('100000', '50000') then
      raise exception 'Pecahan % tidak dikenal (hanya 100.000 dan 50.000)', v_kunci using errcode = 'P0001';
    end if;
    v_rp := coalesce(public.bilangan_valid(p_pecahan -> v_kunci, 'Pecahan ' || v_kunci, 1000000000000), 0);
    if v_rp % v_kunci::bigint <> 0 then
      raise exception 'Pecahan %: Rp % bukan kelipatan %', v_kunci, v_rp, v_kunci using errcode = 'P0001';
    end if;
    v_hasil := v_hasil || jsonb_build_object(v_kunci, v_rp);
  end loop;
  return v_hasil;
end;
$$;

revoke all on function public._pecahan_valid(jsonb) from public, anon, authenticated;

-- Lengkapi hasil hitung dengan uang logam & rincian pecahan.
-- Uang Kertas = Jumlah Fisik − Uang Logam; lembar = Rp ÷ nominal; selisih = Uang Kertas − Σ pecahan.
create or replace function public._rincian_setoran(p_hitung jsonb, p_uang_logam bigint, p_pecahan jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_logam   bigint := coalesce(p_uang_logam, 0);
  v_kertas  bigint;
  v_total   bigint;
  v_rincian jsonb;
begin
  if v_logam < 0 or v_logam > 1000000000000 then
    raise exception 'Uang logam harus bilangan bulat ≥ 0' using errcode = 'P0001';
  end if;
  if v_logam > 0 and v_logam > (p_hitung ->> 'jumlah_fisik')::bigint then
    raise exception 'Uang logam melebihi Jumlah Fisik Uang' using errcode = 'P0001';
  end if;
  v_kertas := (p_hitung ->> 'jumlah_fisik')::bigint - v_logam;

  select
    coalesce(sum(rp), 0),
    jsonb_agg(jsonb_build_object('nominal', nominal, 'rp', rp, 'lembar', rp / nominal) order by nominal desc)
  into v_total, v_rincian
  from (
    select x.nominal, coalesce((p_pecahan ->> x.nominal::text)::bigint, 0) as rp
    from (values (100000::bigint), (50000::bigint)) x(nominal)
  ) y;

  return p_hitung || jsonb_build_object(
    'uang_logam',      v_logam,
    'uang_kertas',     v_kertas,
    'pecahan',         p_pecahan,
    'rincian_pecahan', v_rincian,
    'total_pecahan',   v_total,
    'selisih_pecahan', v_kertas - v_total
  );
end;
$$;

revoke all on function public._rincian_setoran(jsonb, bigint, jsonb) from public, anon, authenticated;

create or replace function public._cek_tanggal_setoran(p_tanggal date)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  perform public.cek_hari_kerja(p_tanggal);
  if p_tanggal > public.hari_ini_jakarta() then
    raise exception 'Setoran untuk tanggal yang akan datang tidak bisa dicetak' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public._cek_tanggal_setoran(date) from public, anon, authenticated;

-- Pratinjau: angka sama dengan cetak, tanpa menyimpan atau mengunci.
create or replace function public.pratinjau_setoran(p_tanggal date, p_jenis text, p_uang_logam bigint, p_pecahan jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._cek_tanggal_setoran(p_tanggal);
  return public._rincian_setoran(public._hitung_setoran(p_tanggal, p_jenis), p_uang_logam, public._pecahan_valid(p_pecahan))
      || jsonb_build_object('nama_pgl', (select nama_pgl from public.setting_umum where id = 1));
end;
$$;

revoke all on function public.pratinjau_setoran(date, text, bigint, jsonb) from public, anon;
grant execute on function public.pratinjau_setoran(date, text, bigint, jsonb) to authenticated;

-- Satu cetakan dari riwayat + penanda rekap berubah sejak dicetak.
create or replace function public._data_cetak_setoran(p_cetak public.cetak_setoran)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  v := jsonb_build_object(
    'id',              p_cetak.id,
    'tanggal',         p_cetak.tanggal,
    'jenis',           p_cetak.jenis,
    'dicetak_pada',    p_cetak.dicetak_pada,
    'dicetak_oleh',    (select nama from public.profiles where id = p_cetak.dicetak_oleh),
    'nama_pgl',        p_cetak.nama_pgl,
    'baris',           p_cetak.baris,
    'sub_total',       p_cetak.sub_total,
    'total_transfer',  p_cetak.total_transfer,
    'net_setoran',     p_cetak.net_setoran,
    'total_biaya',     p_cetak.total_biaya,
    'jumlah_fisik',    p_cetak.jumlah_fisik
  );
  v := public._rincian_setoran(v, p_cetak.uang_logam, p_cetak.pecahan);
  return v || jsonb_build_object(
    'berubah', public._sidik_setoran(v) <> public._sidik_setoran(public._hitung_setoran(p_cetak.tanggal, p_cetak.jenis))
  );
end;
$$;

revoke all on function public._data_cetak_setoran(public.cetak_setoran) from public, anon, authenticated;

-- Cetak: hitung dari rekap, simpan riwayat; rokok sekaligus mengunci tanggal itu (cetak ulang mengunci lagi).
create or replace function public.catat_cetak_setoran(p_tanggal date, p_jenis text, p_uang_logam bigint, p_pecahan jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pecahan jsonb;
  v         jsonb;
  v_cetak   public.cetak_setoran;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._cek_tanggal_setoran(p_tanggal);
  v_pecahan := public._pecahan_valid(p_pecahan);
  if p_jenis = 'rokok' then
    -- Tunggu rekap motoris yang sedang disimpan, lalu hitung dari data terbaru.
    perform public._kunci_tanggal_rekap(p_tanggal, true);
  end if;
  v := public._rincian_setoran(public._hitung_setoran(p_tanggal, p_jenis), p_uang_logam, v_pecahan);

  insert into public.cetak_setoran (
    tanggal, jenis, uang_logam, pecahan, sub_total, total_transfer, net_setoran, total_biaya,
    jumlah_fisik, uang_kertas, total_pecahan, selisih_pecahan, baris, nama_pgl
  )
  values (
    p_tanggal, p_jenis, (v ->> 'uang_logam')::bigint, v_pecahan,
    (v ->> 'sub_total')::bigint, (v ->> 'total_transfer')::bigint, (v ->> 'net_setoran')::bigint,
    (v ->> 'total_biaya')::bigint, (v ->> 'jumlah_fisik')::bigint, (v ->> 'uang_kertas')::bigint,
    (v ->> 'total_pecahan')::bigint, (v ->> 'selisih_pecahan')::bigint, v -> 'baris',
    (select nama_pgl from public.setting_umum where id = 1)
  )
  returning * into v_cetak;

  if p_jenis = 'rokok' then
    insert into public.kunci_rekap as k (tanggal, terkunci, dikunci_pada, dikunci_oleh)
    values (p_tanggal, true, now(), auth.uid())
    on conflict (tanggal) do update set terkunci = true, dikunci_pada = now(), dikunci_oleh = auth.uid();
  end if;

  return public._data_cetak_setoran(v_cetak);
end;
$$;

revoke all on function public.catat_cetak_setoran(date, text, bigint, jsonb) from public, anon;
grant execute on function public.catat_cetak_setoran(date, text, bigint, jsonb) to authenticated;

-- Lihat cetakan lama (snapshot, tidak mengunci).
create or replace function public.ambil_cetak_setoran(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cetak public.cetak_setoran;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v_cetak from public.cetak_setoran where id = p_id;
  if not found then
    raise exception 'Cetakan tidak ditemukan' using errcode = 'P0002';
  end if;
  return public._data_cetak_setoran(v_cetak);
end;
$$;

revoke all on function public.ambil_cetak_setoran(uuid) from public, anon;
grant execute on function public.ambil_cetak_setoran(uuid) to authenticated;

-- Info tab Setoran: status kunci, riwayat cetak (terbaru dulu) dan penanda berubah per jenis.
create or replace function public.info_setoran(p_tanggal date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kunci   public.kunci_rekap;
  v_sidik   jsonb := '{}'::jsonb;
  v_jenis   text;
  v_riwayat jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;
  select * into v_kunci from public.kunci_rekap where tanggal = p_tanggal;

  foreach v_jenis in array array['rokok', 'kopi'] loop
    if exists (select 1 from public.cetak_setoran where tanggal = p_tanggal and jenis = v_jenis) then
      v_sidik := v_sidik || jsonb_build_object(v_jenis, public._sidik_setoran(public._hitung_setoran(p_tanggal, v_jenis)));
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'jenis', c.jenis, 'dicetak_pada', c.dicetak_pada, 'dicetak_oleh', p.nama,
      'sub_total', c.sub_total, 'net_setoran', c.net_setoran, 'jumlah_fisik', c.jumlah_fisik,
      'uang_kertas', c.uang_kertas, 'selisih_pecahan', c.selisih_pecahan,
      'berubah', public._sidik_setoran(to_jsonb(c)) <> v_sidik -> c.jenis
    ) order by c.urut desc), '[]'::jsonb)
  into v_riwayat
  from public.cetak_setoran c
  left join public.profiles p on p.id = c.dicetak_oleh
  where c.tanggal = p_tanggal;

  return jsonb_build_object(
    'tanggal', p_tanggal,
    'kunci', case when v_kunci.tanggal is null then null else jsonb_build_object(
      'terkunci', v_kunci.terkunci, 'dikunci_pada', v_kunci.dikunci_pada,
      'dibuka_pada', v_kunci.dibuka_pada, 'alasan_buka', v_kunci.alasan_buka) end,
    'riwayat', v_riwayat,
    -- Peringatan tab Setoran: tanggal terkunci dan rekap berubah sejak cetak rokok terakhir.
    'rokok_berubah', coalesce(v_kunci.terkunci, false) and coalesce((
      select (r ->> 'berubah')::boolean from jsonb_array_elements(v_riwayat) r
      where r ->> 'jenis' = 'rokok' limit 1), false)
  );
end;
$$;

revoke all on function public.info_setoran(date) from public, anon;
grant execute on function public.info_setoran(date) to authenticated;

-- ---------- Cetak stok (4.7c, keputusan No. 20) ----------
-- Pecah qty bks menjadi bal/slop/bks (1 slop = 10 bks; bal = isi_per_bal, kosong → tanpa bal). Negatif → null.
create or replace function public._pecah_bks(p_qty integer, p_isi_per_bal integer)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when p_qty is null or p_qty < 0 then null else jsonb_build_object(
    'bal',  case when p_isi_per_bal > 0 then p_qty / p_isi_per_bal end,
    'slop', (case when p_isi_per_bal > 0 then p_qty % p_isi_per_bal else p_qty end) / 10,
    'bks',  (case when p_isi_per_bal > 0 then p_qty % p_isi_per_bal else p_qty end) % 10
  ) end;
$$;

revoke all on function public._pecah_bks(integer, integer) from public, anon;
grant execute on function public._pecah_bks(integer, integer) to authenticated;

-- Per produk yang punya bon tanggal itu:
--   punya bon awal & flat    : Stok Awal = qty per motoris (generate) × jumlah motoris yang punya baris bon awal
--                              (termasuk yang diubah ke 0/angka lain); penambahan tidak dihitung
--   punya bon awal & non-flat: Stok Awal = Σ bon awal + Σ penambahan
--   tanpa bon awal (No. 20)  : bagian paling bawah, Stok Awal = Σ penambahan
-- Penjualan = terjual + N+; Sisa = Stok Awal − Penjualan; Sisa Pembawaan dari bon_stok_harian.
create or replace function public.data_cetak_stok(p_tanggal date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_baris jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;

  with a as (
    select
      m.produk_id,
      count(distinct m.karyawan_id) filter (where m.jenis = 'bon_awal')::integer as n_bon,
      coalesce(sum(m.qty) filter (where m.jenis = 'bon_awal'), 0)::integer   as bon_awal,
      coalesce(sum(m.qty) filter (where m.jenis = 'penambahan'), 0)::integer as penambahan,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'terjual'), 0))::integer as terjual,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'nplus'), 0))::integer   as nplus
    from public.stok_mutasi m
    where m.tanggal = p_tanggal
    group by m.produk_id
    having bool_or(m.jenis in ('bon_awal', 'penambahan'))
  ),
  s as (
    select a.*, p.kode, p.nama, coalesce(p.nama_cetak, p.nama) as label, p.kategori, p.satuan,
      p.isi_per_bal, p.is_flat, p.urutan,
      coalesce(b.qty_per_motoris, p.flat_per_motoris, 0) as qty_per_motoris,
      coalesce(b.sisa_pembawaan, 0) as sisa_pembawaan,
      case when a.n_bon = 0 then 'tanpa_bon_awal' when p.kategori = 'rokok' then 'rokok' else 'gonusa' end as bagian,
      (a.n_bon > 0 and p.is_flat) as flat,
      case when a.n_bon = 0 then a.penambahan
           when p.is_flat then coalesce(b.qty_per_motoris, p.flat_per_motoris, 0) * a.n_bon
           else a.bon_awal + a.penambahan end as stok_awal
    from a
    join public.produk p on p.id = a.produk_id
    left join public.bon_stok_harian b on b.tanggal = p_tanggal and b.produk_id = a.produk_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'produk_id', produk_id, 'kode', kode, 'nama', nama, 'label', label, 'kategori', kategori,
      'satuan', satuan, 'isi_per_bal', isi_per_bal, 'bagian', bagian, 'flat', flat,
      'jumlah_motoris', n_bon, 'qty_per_motoris', case when flat then qty_per_motoris end,
      'bon_awal', bon_awal, 'penambahan', penambahan, 'terjual', terjual, 'nplus', nplus,
      'stok_awal', stok_awal, 'penjualan', terjual + nplus, 'sisa', stok_awal - terjual - nplus,
      'sisa_pembawaan', sisa_pembawaan,
      -- Tampilan bantu (tidak dicetak).
      'selisih_bon_awal', case when flat then stok_awal - bon_awal end,
      'bawaan_pecah', case when satuan = 'bks' then public._pecah_bks(stok_awal, isi_per_bal) end,
      'sisa_pecah',   case when satuan = 'bks' then public._pecah_bks(stok_awal - terjual - nplus, isi_per_bal) end
    ) order by case bagian when 'rokok' then 1 when 'gonusa' then 2 else 3 end, urutan, nama), '[]'::jsonb)
  into v_baris
  from s;

  return jsonb_build_object(
    'tanggal', p_tanggal,
    'rokok',          coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'rokok'), '[]'::jsonb),
    'gonusa',         coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'gonusa'), '[]'::jsonb),
    'tanpa_bon_awal', coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'tanpa_bon_awal'), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.data_cetak_stok(date) from public, anon;
grant execute on function public.data_cetak_stok(date) to authenticated;

-- ---------- Rekap harian (export Excel 4.16) ----------
-- Per tanggal kerja (Sabtu/Minggu dilewati, maks 62 hari) × motoris (aktif ∪ yang punya rekap tanggal itu).
-- Kolom produk: rokok aktif (urutan), lalu Gonusa aktif (Kopi dulu). Nilai per produk sejajar urutan `produk`:
-- rokok {ec, qty, q = QTY ÷ isi per bal (2 desimal), nominal = QTY × harga snapshot}; Gonusa {ec, qty}.
create or replace function public.data_rekap_harian(p_tgl_mulai date, p_tgl_selesai date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_produk  jsonb;
  v_tanggal jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_tgl_mulai is null or p_tgl_selesai is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;
  if p_tgl_selesai < p_tgl_mulai then
    raise exception 'Tanggal selesai tidak boleh sebelum tanggal mulai' using errcode = 'P0001';
  end if;
  if p_tgl_selesai - p_tgl_mulai + 1 > 62 then
    raise exception 'Rentang maksimal 62 hari' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'kode', p.kode, 'nama', p.nama, 'label', coalesce(p.nama_cetak, p.nama),
      'kategori', p.kategori, 'satuan', p.satuan, 'isi_per_bal', p.isi_per_bal, 'prioritas', p.prioritas
    ) order by p.kategori = 'gonusa', p.kategori = 'gonusa' and p.peran_kpi is distinct from 'kopi', p.urutan, p.nama), '[]'::jsonb)
  into v_produk
  from public.produk p
  where p.is_active;

  with px as (
    select (e.p ->> 'id')::uuid as id, e.p ->> 'kategori' as kategori, (e.p ->> 'isi_per_bal')::integer as isi_per_bal, e.n
    from jsonb_array_elements(v_produk) with ordinality e(p, n)
  ),
  hari as (
    select d::date as tanggal
    from generate_series(p_tgl_mulai, p_tgl_selesai, interval '1 day') d
    where extract(isodow from d) < 6
  ),
  rekap as (
    select r.* from public.rekap_harian r
    where r.tanggal between p_tgl_mulai and p_tgl_selesai and r.dihapus_pada is null
  ),
  orang as (
    select h.tanggal, p.id as karyawan_id, p.id_karyawan, p.nama, r.id as rekap_id,
      coalesce(r.call, 0) as call, coalesce(r.ec_p1, 0) as ec_p1, coalesce(r.ec_p2, 0) as ec_p2
    from hari h
    cross join public.profiles p
    left join rekap r on r.tanggal = h.tanggal and r.karyawan_id = p.id
    where p.role = 'motoris' and (p.status = 'aktif' or r.id is not null)
  ),
  baris as (
    select o.tanggal, o.nama, o.id_karyawan, jsonb_build_object(
      'karyawan_id', o.karyawan_id, 'id_karyawan', o.id_karyawan, 'nama', o.nama, 'ada_rekap', o.rekap_id is not null,
      'call', o.call, 'ec_p1', o.ec_p1, 'ec_p2', o.ec_p2,
      'nilai', coalesce((
        select jsonb_agg(
          case when x.kategori = 'rokok' then jsonb_build_object(
            'ec', coalesce(i.ec, 0), 'qty', coalesce(i.qty, 0),
            'q', case when x.isi_per_bal > 0 then round(coalesce(i.qty, 0)::numeric / x.isi_per_bal, 2) end,
            'nominal', coalesce(i.qty::bigint * i.harga, 0))
          else jsonb_build_object('ec', coalesce(i.ec, 0), 'qty', coalesce(i.qty, 0)) end
          order by x.n)
        from px x
        left join public.rekap_harian_item i on i.rekap_id = o.rekap_id and i.produk_id = x.id
      ), '[]'::jsonb)
    ) as data
    from orang o
  )
  select coalesce(jsonb_agg(jsonb_build_object('tanggal', h.tanggal, 'baris', coalesce((
      select jsonb_agg(b.data order by b.nama, b.id_karyawan) from baris b where b.tanggal = h.tanggal
    ), '[]'::jsonb)) order by h.tanggal), '[]'::jsonb)
  into v_tanggal
  from hari h;

  return jsonb_build_object('tgl_mulai', p_tgl_mulai, 'tgl_selesai', p_tgl_selesai, 'produk', v_produk, 'tanggal', v_tanggal);
end;
$$;

revoke all on function public.data_rekap_harian(date, date) from public, anon;
grant execute on function public.data_rekap_harian(date, date) to authenticated;
