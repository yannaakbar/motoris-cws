-- =============================================================
-- 0019_setting_gaji_insentif.sql
-- Modul 4.11 — parameter gaji, aturan insentif, setting umum:
--   - parameter_gaji.berlaku_mulai = "berlaku mulai slip bulan X" (keputusan No. 16)
--   - baris yang sudah dipakai slip tidak bisa diubah/dihapus; baris baru tidak boleh
--     berlaku mundur ke bulan yang sudah punya slip (agar slip lama tetap konsisten)
--   - v_parameter_gaji: jumlah slip pemakai & penanda "berlaku slip bulan ini"
--   - _komponen_slip (internal, dipakai lagi di 4.13), pratinjau_slip, pratinjau_slip_nilai
--   - simpan_aturan_insentif (7 KPI sekaligus, default / per periode), hapus_aturan_insentif_periode
--   - aturan insentif periode ditutup terkunci; ubah default membekukan aturan lama periode ditutup
--   - produk N+ di setting umum harus produk aktif
-- Keputusan: No. 4, 5, 9, 16, 24e.
-- =============================================================

-- ---------- Parameter gaji ----------
comment on table public.parameter_gaji is
  'Perubahan = baris baru (keputusan No. 16). Slip bulan N memakai baris dengan berlaku_mulai terbaru ≤ tanggal 1 bulan N (parameter_gaji_untuk_bulan). Baris yang sudah dipakai slip_gaji tidak bisa diubah/dihapus.';
comment on column public.parameter_gaji.berlaku_mulai is
  'Selalu tanggal 1 = "berlaku mulai slip bulan X" (keputusan No. 16): dipakai slip bulan X dan seterusnya sampai ada baris yang lebih baru. Bukan tanggal kalender periode gaji.';

create or replace function public._jaga_parameter_gaji()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slip_terakhir date;
begin
  if tg_op in ('UPDATE', 'DELETE')
     and exists (select 1 from public.slip_gaji s where s.parameter_gaji_id = old.id) then
    raise exception 'Sudah dipakai slip, buat baris baru' using errcode = 'P0001';
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    -- Parameter tidak boleh berlaku mundur ke bulan yang sudah punya slip (slip itu memakai parameter lain).
    select max(make_date(s.tahun, s.bulan, 1)) into v_slip_terakhir
    from public.slip_gaji s
    where s.dihapus_pada is null;
    if v_slip_terakhir is not null and new.berlaku_mulai <= v_slip_terakhir then
      raise exception 'Sudah ada slip gaji %; parameter baru hanya boleh berlaku mulai slip % atau sesudahnya.',
        public.label_periode(extract(month from v_slip_terakhir)::integer, extract(year from v_slip_terakhir)::integer),
        public.label_periode(extract(month from v_slip_terakhir + interval '1 month')::integer,
                             extract(year from v_slip_terakhir + interval '1 month')::integer)
        using errcode = 'P0001';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public._jaga_parameter_gaji() from public, anon, authenticated;

create trigger parameter_gaji_jaga
  before insert or update or delete on public.parameter_gaji
  for each row execute function public._jaga_parameter_gaji();

create view public.v_parameter_gaji
with (security_invoker = true) as
select
  p.*,
  extract(month from p.berlaku_mulai)::integer as bulan,
  extract(year  from p.berlaku_mulai)::integer as tahun,
  (select count(*) from public.slip_gaji s where s.parameter_gaji_id = p.id)::integer as jumlah_slip,
  p.id is not distinct from public.parameter_gaji_untuk_bulan(
    extract(month from public.hari_ini_jakarta())::integer,
    extract(year  from public.hari_ini_jakarta())::integer) as berlaku_slip_ini
from public.parameter_gaji p;

comment on view public.v_parameter_gaji is 'Riwayat parameter gaji + jumlah slip pemakai (> 0 = terkunci) + penanda baris yang berlaku untuk slip bulan ini (WIB).';

-- ---------- Komponen slip ----------
-- Penerimaan & potongan tetap dari parameter gaji (tanpa insentif & PPh 21):
-- gaji pokok/bensin/makan = tarif harian × HK aktual; BPJS = round(persen% × dasar upah), setengah ke atas
-- (keputusan No. 4); biaya transfer hanya bila bukan BCA.
create or replace function public._komponen_slip(p public.parameter_gaji, p_hk_aktual integer, p_bank_bca boolean)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_gaji_pokok  bigint;
  v_bensin      bigint;
  v_makan       bigint;
  v_tunjangan   bigint;
  v_bpjs_tk     bigint;
  v_bpjs_kes    bigint;
  v_jaminan     bigint;
  v_transfer    bigint;
  v_penerimaan  bigint;
  v_potongan    bigint;
begin
  if p_hk_aktual is null or p_hk_aktual < 0 or p_hk_aktual > 31 then
    raise exception 'HK aktual harus bilangan bulat 0–31' using errcode = 'P0001';
  end if;
  if p_bank_bca is null then
    raise exception 'Pilih bank BCA atau bukan BCA' using errcode = 'P0001';
  end if;

  v_gaji_pokok := p.gaji_pokok_harian  * p_hk_aktual;
  v_bensin     := p.uang_bensin_harian * p_hk_aktual;
  v_makan      := p.uang_makan_harian  * p_hk_aktual;
  v_tunjangan  := p.tunjangan_tetap;
  v_bpjs_tk    := round(p.dasar_upah_bpjs * p.persen_bpjs_tk  / 100)::bigint;
  v_bpjs_kes   := round(p.dasar_upah_bpjs * p.persen_bpjs_kes / 100)::bigint;
  v_jaminan    := p.jaminan;
  v_transfer   := case when p_bank_bca then 0 else p.biaya_transfer_non_bca end;
  v_penerimaan := v_gaji_pokok + v_bensin + v_makan + v_tunjangan;
  v_potongan   := v_bpjs_tk + v_bpjs_kes + v_jaminan + v_transfer;

  return jsonb_build_object(
    'hk_aktual',        p_hk_aktual,
    'bank_bca',         p_bank_bca,
    'gaji_pokok',       v_gaji_pokok,
    'uang_bensin',      v_bensin,
    'uang_makan',       v_makan,
    'tunjangan_tetap',  v_tunjangan,
    'total_penerimaan', v_penerimaan,
    'bpjs_tk',          v_bpjs_tk,
    'bpjs_kes',         v_bpjs_kes,
    'jaminan',          v_jaminan,
    'biaya_transfer',   v_transfer,
    'total_potongan',   v_potongan,
    'diterima',         v_penerimaan - v_potongan
  );
end;
$$;

revoke all on function public._komponen_slip(public.parameter_gaji, integer, boolean) from public, anon, authenticated;

-- Pratinjau dari baris parameter yang sudah tersimpan (khusus admin).
create or replace function public.pratinjau_slip(p_parameter_id uuid, p_hk_aktual integer, p_bank_bca boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.parameter_gaji;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v_p from public.parameter_gaji where id = p_parameter_id;
  if not found then
    raise exception 'Parameter gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  return public._komponen_slip(v_p, p_hk_aktual, p_bank_bca);
end;
$$;

revoke all on function public.pratinjau_slip(uuid, integer, boolean) from public, anon;
grant execute on function public.pratinjau_slip(uuid, integer, boolean) to authenticated;

-- Persen 0–100, maksimal 2 desimal.
create or replace function public._persen_valid(p_nilai jsonb, p_label text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric;
begin
  if p_nilai is null or jsonb_typeof(p_nilai) <> 'number' then
    raise exception '% wajib diisi angka', p_label using errcode = 'P0001';
  end if;
  v := (p_nilai #>> '{}')::numeric;
  if v < 0 or v > 100 or v <> round(v, 2) then
    raise exception '% harus 0–100, maksimal 2 desimal', p_label using errcode = 'P0001';
  end if;
  return v;
end;
$$;

revoke all on function public._persen_valid(jsonb, text) from public, anon, authenticated;

-- Pratinjau dari nilai form yang belum disimpan (khusus admin). Rumus sama: _komponen_slip.
create or replace function public.pratinjau_slip_nilai(p_nilai jsonb, p_hk_aktual integer, p_bank_bca boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.parameter_gaji;
  v_maks constant numeric := 1000000000000;
  v_rp   bigint;
  v_kol  text;
  v_label text;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_nilai is null or jsonb_typeof(p_nilai) <> 'object' then
    raise exception 'Nilai parameter tidak valid' using errcode = 'P0001';
  end if;

  for v_kol, v_label in
    select * from (values
      ('gaji_pokok_harian', 'Gaji pokok harian'), ('uang_bensin_harian', 'Uang bensin harian'),
      ('uang_makan_harian', 'Uang makan harian'), ('tunjangan_tetap', 'Tunjangan tetap'),
      ('dasar_upah_bpjs', 'Dasar upah BPJS'), ('jaminan', 'Jaminan'),
      ('biaya_transfer_non_bca', 'Biaya transfer non-BCA')) as k (kol, label)
  loop
    v_rp := public.bilangan_valid(p_nilai -> v_kol, v_label, v_maks);
    if v_rp is null then
      raise exception '% wajib diisi', v_label using errcode = 'P0001';
    end if;
  end loop;
  perform public._persen_valid(p_nilai -> 'persen_bpjs_tk', '% BPJS Ketenagakerjaan');
  perform public._persen_valid(p_nilai -> 'persen_bpjs_kes', '% BPJS Kesehatan');

  v_p := jsonb_populate_record(null::public.parameter_gaji, p_nilai);
  return public._komponen_slip(v_p, p_hk_aktual, p_bank_bca);
end;
$$;

revoke all on function public.pratinjau_slip_nilai(jsonb, integer, boolean) from public, anon;
grant execute on function public.pratinjau_slip_nilai(jsonb, integer, boolean) to authenticated;

-- ---------- Aturan insentif: kunci periode ditutup ----------
-- tolak_periode_ditutup diperluas ke aturan_insentif (periode_id null = default, tidak dikunci).
-- Pengecualian satu-satunya: simpan_aturan_insentif membekukan aturan default lama ke periode ditutup
-- (penanda transaksi app.bekukan_aturan_ditutup, tidak bisa diset dari PostgREST).
create or replace function public.tolak_periode_ditutup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris jsonb;
  v_label text;
begin
  if tg_table_name = 'aturan_insentif' and tg_op = 'INSERT'
     and current_setting('app.bekukan_aturan_ditutup', true) = 'on' then
    return new;
  end if;

  foreach v_baris in array array[
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end
  ] loop
    continue when v_baris is null;
    if tg_table_name in ('target_kpi', 'realisasi_kpi', 'aturan_insentif') then
      v_label := public.periode_ditutup_id((v_baris ->> 'periode_id')::uuid);
    elsif tg_table_name = 'rekap_harian_item' then
      v_label := public.periode_ditutup_tanggal(
        (select r.tanggal from public.rekap_harian r where r.id = (v_baris ->> 'rekap_id')::uuid));
    else
      v_label := public.periode_ditutup_tanggal((v_baris ->> 'tanggal')::date);
    end if;
    if v_label is not null then
      raise exception 'Periode % sudah ditutup; data tidak bisa diubah. Buka kembali periode lewat menu Periode KPI bila perlu koreksi.', v_label
        using errcode = 'P0001';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.tolak_periode_ditutup() from public, anon, authenticated;

create trigger aturan_insentif_kunci_periode
  before insert or update or delete on public.aturan_insentif
  for each row execute function public.tolak_periode_ditutup();

-- ---------- Aturan insentif: KPI penentu efektif ----------
-- Aturan periode menimpa default per KPI (sama dengan status_kpi_untuk). null = aturan default saja.
create or replace function public._kpi_penentu_efektif(p_periode_id uuid)
returns public.kode_kpi[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(k order by k), '{}')
  from unnest(enum_range(null::public.kode_kpi)) k
  where coalesce(
    (select a.is_penentu from public.aturan_insentif a where p_periode_id is not null and a.periode_id = p_periode_id and a.kpi = k),
    (select a.is_penentu from public.aturan_insentif a where a.periode_id is null and a.kpi = k),
    false);
$$;

revoke all on function public._kpi_penentu_efektif(uuid) from public, anon, authenticated;

-- Periode (tidak ditutup, punya target) yang KPI penentu efektifnya berbeda dari snapshot sebelum perubahan.
create or replace function public._periode_penentu_berubah(p_sebelum jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', pk.id, 'bulan', pk.bulan, 'tahun', pk.tahun)
                            order by pk.tahun desc, pk.bulan desc), '[]'::jsonb)
  from public.periode_kpi pk
  where pk.status <> 'ditutup'
    and (p_sebelum -> (pk.id::text)) is distinct from to_jsonb(public._kpi_penentu_efektif(pk.id))
    and exists (select 1 from public.target_kpi t where t.periode_id = pk.id and t.dihapus_pada is null);
$$;

revoke all on function public._periode_penentu_berubah(jsonb) from public, anon, authenticated;

create or replace function public._snapshot_penentu()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(pk.id::text, to_jsonb(public._kpi_penentu_efektif(pk.id))), '{}'::jsonb)
  from public.periode_kpi pk
  where pk.status <> 'ditutup';
$$;

revoke all on function public._snapshot_penentu() from public, anon, authenticated;

-- Setiap periode (dan default) wajib punya minimal satu KPI penentu efektif.
create or replace function public._cek_minimal_penentu()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_label text;
begin
  if cardinality(public._kpi_penentu_efektif(null)) = 0 then
    raise exception 'Minimal satu KPI penentu lolos di aturan default' using errcode = 'P0001';
  end if;
  select public.label_periode(pk.bulan, pk.tahun) into v_label
  from public.periode_kpi pk
  where cardinality(public._kpi_penentu_efektif(pk.id)) = 0
  order by pk.tahun desc, pk.bulan desc
  limit 1;
  if v_label is not null then
    raise exception 'Periode % tidak punya KPI penentu lolos; minimal satu KPI penentu', v_label using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public._cek_minimal_penentu() from public, anon, authenticated;

-- ---------- Simpan aturan insentif (7 KPI dalam satu transaksi) ----------
create type public._aturan_kpi as (kpi public.kode_kpi, nominal bigint, is_penentu boolean);

-- p_periode_id null = aturan default. p_aturan = [{kpi, nominal, is_penentu}] × 7.
-- Ubah default: aturan default lama dibekukan ke periode ditutup yang belum punya aturan khusus,
-- agar periode ditutup tidak ikut berubah.
-- Tidak menghitung ulang realisasi (keputusan No. 24e); hasil berisi periode yang perlu dihitung ulang.
create or replace function public.simpan_aturan_insentif(p_periode_id uuid, p_aturan jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label        text;
  v_sebelum      jsonb;
  v_penentu_lama public.kode_kpi[];
  v_aturan       public._aturan_kpi[];
  v_baru         public._aturan_kpi;
  v_berubah      boolean := false;
  v_n            integer;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  if p_periode_id is not null then
    if not exists (select 1 from public.periode_kpi where id = p_periode_id) then
      raise exception 'Periode tidak ditemukan' using errcode = 'P0002';
    end if;
    v_label := public.periode_ditutup_id(p_periode_id);
    if v_label is not null then
      raise exception 'Periode % sudah ditutup; aturan insentifnya tidak bisa diubah.', v_label using errcode = 'P0001';
    end if;
  end if;

  -- Validasi: tepat 7 KPI berbeda, nominal bulat ≥ 0, penentu boolean, minimal satu penentu.
  if p_aturan is null or jsonb_typeof(p_aturan) <> 'array' then
    raise exception 'Aturan insentif tidak valid' using errcode = 'P0001';
  end if;
  select count(distinct e ->> 'kpi') into v_n
  from jsonb_array_elements(p_aturan) e
  where e ->> 'kpi' in (select unnest(enum_range(null::public.kode_kpi))::text);
  if v_n <> 7 or jsonb_array_length(p_aturan) <> 7 then
    raise exception 'Aturan harus berisi 7 KPI (EC P1, EC P2, EC GDP, Omset, Call, Kopi, HK), masing-masing sekali' using errcode = 'P0001';
  end if;

  select array_agg(row(
           (e ->> 'kpi')::public.kode_kpi,
           public.bilangan_valid(e -> 'nominal', 'Nominal ' || case e ->> 'kpi'
             when 'ec_p1' then 'EC P1' when 'ec_p2' then 'EC P2' when 'ec_gdp' then 'EC GDP' when 'omset' then 'Omset'
             when 'call' then 'Call' when 'kopi' then 'Kopi' else 'HK' end, 1000000000000),
           case jsonb_typeof(e -> 'is_penentu') when 'boolean' then (e ->> 'is_penentu')::boolean end
         )::public._aturan_kpi)
  into v_aturan
  from jsonb_array_elements(p_aturan) e;
  if exists (select 1 from unnest(v_aturan) b where b.nominal is null) then
    raise exception 'Nominal setiap KPI wajib diisi (boleh 0)' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v_aturan) b where b.is_penentu is null) then
    raise exception 'Centang KPI penentu tidak valid' using errcode = 'P0001';
  end if;
  if not exists (select 1 from unnest(v_aturan) b where b.is_penentu) then
    raise exception 'Minimal satu KPI penentu lolos' using errcode = 'P0001';
  end if;

  v_berubah := exists (
    select 1 from unnest(v_aturan) b
    left join public.aturan_insentif a on a.periode_id is not distinct from p_periode_id and a.kpi = b.kpi
    where a.id is null or (a.nominal, a.is_penentu) is distinct from (b.nominal, b.is_penentu));
  if not v_berubah then
    return jsonb_build_object('berubah', false, 'penentu_berubah', false, 'periode_terdampak', '[]'::jsonb);
  end if;

  v_sebelum := public._snapshot_penentu();
  v_penentu_lama := public._kpi_penentu_efektif(p_periode_id);

  if p_periode_id is null then
    perform set_config('app.bekukan_aturan_ditutup', 'on', true);
    insert into public.aturan_insentif (periode_id, kpi, nominal, is_penentu)
    select pk.id, a.kpi, a.nominal, a.is_penentu
    from public.periode_kpi pk
    cross join public.aturan_insentif a
    where pk.status = 'ditutup' and a.periode_id is null
    on conflict (periode_id, kpi) do nothing;
    perform set_config('app.bekukan_aturan_ditutup', '', true);
  end if;

  foreach v_baru in array v_aturan loop
    insert into public.aturan_insentif (periode_id, kpi, nominal, is_penentu)
    values (p_periode_id, v_baru.kpi, v_baru.nominal, v_baru.is_penentu)
    on conflict (periode_id, kpi) do update
      set nominal = excluded.nominal, is_penentu = excluded.is_penentu
      where (public.aturan_insentif.nominal, public.aturan_insentif.is_penentu)
            is distinct from (excluded.nominal, excluded.is_penentu);
  end loop;

  perform public._cek_minimal_penentu();

  return jsonb_build_object(
    'berubah', true,
    'penentu_berubah', v_penentu_lama is distinct from public._kpi_penentu_efektif(p_periode_id),
    'periode_terdampak', public._periode_penentu_berubah(v_sebelum));
end;
$$;

revoke all on function public.simpan_aturan_insentif(uuid, jsonb) from public, anon;
grant execute on function public.simpan_aturan_insentif(uuid, jsonb) to authenticated;

-- Hapus aturan khusus periode → periode kembali memakai aturan default.
create or replace function public.hapus_aturan_insentif_periode(p_periode_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label   text;
  v_sebelum jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_periode_id is null then
    raise exception 'Aturan default tidak bisa dihapus' using errcode = 'P0001';
  end if;
  v_label := public.periode_ditutup_id(p_periode_id);
  if v_label is not null then
    raise exception 'Periode % sudah ditutup; aturan insentifnya tidak bisa diubah.', v_label using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.aturan_insentif where periode_id = p_periode_id) then
    raise exception 'Periode ini belum punya aturan khusus' using errcode = 'P0002';
  end if;

  v_sebelum := public._snapshot_penentu();
  delete from public.aturan_insentif where periode_id = p_periode_id;
  perform public._cek_minimal_penentu();

  return jsonb_build_object(
    'berubah', true,
    'penentu_berubah', (v_sebelum -> (p_periode_id::text)) is distinct from to_jsonb(public._kpi_penentu_efektif(p_periode_id)),
    'periode_terdampak', public._periode_penentu_berubah(v_sebelum));
end;
$$;

revoke all on function public.hapus_aturan_insentif_periode(uuid) from public, anon;
grant execute on function public.hapus_aturan_insentif_periode(uuid) to authenticated;

-- ---------- Setting umum: produk N+ harus aktif ----------
comment on column public.setting_umum.produk_nplus_id is
  'Produk N+ (barang bonus, keputusan No. 9); null = isian N+ disembunyikan. Disalin ke rekap_harian.nplus_produk_id saat rekap disimpan, sehingga mengganti setting tidak mengubah rekap lama.';

create or replace function public._cek_produk_nplus()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.produk_nplus_id is not null
     and new.produk_nplus_id is distinct from old.produk_nplus_id
     and not exists (select 1 from public.produk where id = new.produk_nplus_id and is_active) then
    raise exception 'Produk N+ harus produk aktif' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public._cek_produk_nplus() from public, anon, authenticated;

create trigger setting_umum_cek_produk_nplus
  before update on public.setting_umum
  for each row execute function public._cek_produk_nplus();
