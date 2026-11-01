-- =============================================================
-- 0021_slip_gaji.sql
-- Modul 4.13 — slip gaji:
--   - periode_gaji: rentang 16 bulan lalu – 15 bulan slip, bayar tgl 30 (Feb 28), HK target Senin–Jumat
--     (keputusan No. 12, 13); bisa diubah admin selama belum ada slip final/dibayar bulan itu
--   - slip_gaji: periode_gaji_id, nomor urut per bulan, penanda HK manual
--   - insentif.dibayar_lewat_slip_id: insentif yang dibayar lewat slip (null = dari menu Insentif)
--   - _hitung_slip (internal, reuse _komponen_slip 0019): insentif bulan N-1, 0 bila dibayar terpisah
--   - generate_slip, ubah_slip_draft, finalkan_slip, batal_final, tandai_slip_dibayar, batal_slip_dibayar, hapus_slip
--   - simpan_periode_gaji (hitung ulang slip draft), info_periode_gaji
--   - v_slip_gaji + peringatan; bucket private aset-slip + path gambar di setting_umum
--   - menu Insentif menolak tandai dibayar insentif yang dipakai slip final/dibayar
-- Keputusan: No. 4, 12, 13, 16, 26, 27.
-- =============================================================

-- ---------- Periode gaji ----------
create table public.periode_gaji (
  id               uuid primary key default gen_random_uuid(),
  bulan            smallint not null check (bulan between 1 and 12),
  tahun            smallint not null check (tahun between 2020 and 2100),
  tgl_mulai        date not null,
  tgl_selesai      date not null,
  tanggal_bayar    date not null,
  hk_target        integer not null check (hk_target between 0 and 31),
  hk_target_manual boolean not null default false,
  dibuat_pada      timestamptz not null default now(),
  diubah_pada      timestamptz not null default now(),
  constraint periode_gaji_bulan_tahun_unik unique (bulan, tahun),
  constraint periode_gaji_rentang_valid check (tgl_selesai >= tgl_mulai),
  -- Satu tanggal rekap = maksimal satu periode gaji (HK aktual tidak terhitung dua kali).
  constraint periode_gaji_tidak_bertumpuk
    exclude using gist (daterange(tgl_mulai, tgl_selesai, '[]') with &&)
);

comment on table public.periode_gaji is
  'Periode gaji per bulan slip (keputusan No. 12), terpisah dari periode KPI. Default: tgl 16 bulan sebelumnya – tgl 15 bulan slip, bayar tgl 30 (Februari 28, No. 13), HK target = Senin–Jumat. Bisa diubah admin selama belum ada slip final/dibayar bulan itu. Tidak dikunci periode KPI ditutup.';
comment on column public.periode_gaji.hk_target_manual is 'false = hk_target dihitung otomatis (Senin–Jumat); true = disesuaikan admin.';

create trigger periode_gaji_set_diubah_pada
  before update on public.periode_gaji
  for each row execute function public.set_diubah_pada();

create trigger periode_gaji_audit
  after insert or update or delete on public.periode_gaji
  for each row execute function public.catat_audit();

alter table public.periode_gaji enable row level security;

create policy periode_gaji_select on public.periode_gaji
  for select to authenticated
  using ((select public.is_admin()) or (select public.is_pengguna_aktif()));

create policy periode_gaji_write_admin on public.periode_gaji
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Default periode gaji bulan slip.
create or replace function public._periode_gaji_default(p_bulan integer, p_tahun integer)
returns public.periode_gaji
language plpgsql
immutable
set search_path = ''
as $$
declare
  v public.periode_gaji;
begin
  if p_bulan is null or p_bulan not between 1 and 12 or p_tahun is null or p_tahun not between 2020 and 2100 then
    raise exception 'Bulan/tahun slip tidak valid' using errcode = 'P0001';
  end if;
  v.bulan         := p_bulan;
  v.tahun         := p_tahun;
  v.tgl_mulai     := (make_date(p_tahun, p_bulan, 16) - interval '1 month')::date;
  v.tgl_selesai   := make_date(p_tahun, p_bulan, 15);
  v.tanggal_bayar := make_date(p_tahun, p_bulan, case when p_bulan = 2 then 28 else 30 end);
  v.hk_target     := public.hitung_hari_kerja(v.tgl_mulai, v.tgl_selesai);
  v.hk_target_manual := false;
  return v;
end;
$$;

revoke all on function public._periode_gaji_default(integer, integer) from public, anon, authenticated;

-- Buat periode gaji default bila belum ada; kembalikan id.
create or replace function public._pastikan_periode_gaji(p_bulan integer, p_tahun integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v    public.periode_gaji;
  v_id uuid;
begin
  select id into v_id from public.periode_gaji where bulan = p_bulan and tahun = p_tahun;
  if v_id is not null then
    return v_id;
  end if;
  v := public._periode_gaji_default(p_bulan, p_tahun);
  begin
    insert into public.periode_gaji (bulan, tahun, tgl_mulai, tgl_selesai, tanggal_bayar, hk_target, hk_target_manual)
    values (v.bulan, v.tahun, v.tgl_mulai, v.tgl_selesai, v.tanggal_bayar, v.hk_target, false)
    on conflict (bulan, tahun) do nothing
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Rentang default periode gaji % bertumpuk dengan periode gaji lain; atur dulu tanggal periode gaji',
      public.label_periode(p_bulan, p_tahun) using errcode = 'P0001';
  end;
  if v_id is null then
    select id into v_id from public.periode_gaji where bulan = p_bulan and tahun = p_tahun;
  end if;
  return v_id;
end;
$$;

revoke all on function public._pastikan_periode_gaji(integer, integer) from public, anon, authenticated;

-- ---------- Kolom baru slip & insentif ----------
alter table public.slip_gaji
  add column periode_gaji_id  uuid references public.periode_gaji (id) on delete restrict,
  add column nomor            integer check (nomor > 0),
  add column hk_target_manual boolean not null default false,
  add column hk_aktual_manual boolean not null default false;

comment on column public.slip_gaji.nomor is 'Nomor urut per bulan slip (SLIP/<tahun>/<BLN>/<nomor 3 digit>); tidak dipakai ulang walau slip dihapus.';
comment on column public.slip_gaji.hk_target_manual is 'true = HK target diubah admin lewat ubah_slip_draft (tidak ikut periode gaji).';
comment on column public.slip_gaji.hk_aktual_manual is 'true = HK aktual diubah admin lewat ubah_slip_draft (tidak ikut rekap).';

-- Isi otomatis periode gaji & nomor untuk setiap slip baru (juga insert langsung).
create or replace function public._isi_slip_gaji()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pg public.periode_gaji;
begin
  if new.periode_gaji_id is null then
    new.periode_gaji_id := public._pastikan_periode_gaji(new.bulan, new.tahun);
  end if;
  select * into v_pg from public.periode_gaji where id = new.periode_gaji_id;
  if v_pg.bulan <> new.bulan or v_pg.tahun <> new.tahun then
    raise exception 'Periode gaji tidak sesuai bulan slip' using errcode = 'P0001';
  end if;
  if new.nomor is null then
    perform pg_advisory_xact_lock(hashtext('nomor_slip:' || new.tahun || '-' || new.bulan));
    select coalesce(max(nomor), 0) + 1 into new.nomor
    from public.slip_gaji where bulan = new.bulan and tahun = new.tahun;
  end if;
  return new;
end;
$$;

revoke all on function public._isi_slip_gaji() from public, anon, authenticated;

create trigger slip_gaji_isi
  before insert on public.slip_gaji
  for each row execute function public._isi_slip_gaji();

-- Backfill slip lama (bila ada): periode gaji default + nomor urut per bulan.
update public.slip_gaji s set periode_gaji_id = public._pastikan_periode_gaji(s.bulan, s.tahun)
where s.periode_gaji_id is null;
update public.slip_gaji s set nomor = x.n
from (select id, row_number() over (partition by tahun, bulan order by dibuat_pada, id)::integer as n
      from public.slip_gaji) x
where x.id = s.id and s.nomor is null;

alter table public.slip_gaji
  alter column periode_gaji_id set not null,
  alter column nomor set not null,
  add constraint slip_gaji_nomor_unik unique (tahun, bulan, nomor);

create index slip_gaji_periode_gaji_idx on public.slip_gaji (periode_gaji_id);

alter table public.insentif
  add column dibayar_lewat_slip_id uuid references public.slip_gaji (id) on delete restrict,
  add constraint insentif_lewat_slip_sudah check (dibayar_lewat_slip_id is null or status_bayar = 'sudah');

comment on column public.insentif.dibayar_lewat_slip_id is
  'Slip yang menandai insentif ini dibayar (tandai_slip_dibayar). null = dibayar dari menu Insentif (dibayar terpisah) atau belum dibayar.';

create or replace function public.nomor_slip(p_bulan integer, p_tahun integer, p_nomor integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'SLIP/' || p_tahun || '/' || upper(left(public.label_periode(p_bulan, p_tahun), 3)) || '/' || lpad(p_nomor::text, 3, '0');
$$;

-- ---------- Bantu hitung ----------
-- Bulan N-1 (Januari → Desember tahun lalu).
create or replace function public._bulan_lalu(p_bulan integer, p_tahun integer, out bulan integer, out tahun integer)
language sql
immutable
set search_path = ''
as $$
  select case when p_bulan = 1 then 12 else p_bulan - 1 end, case when p_bulan = 1 then p_tahun - 1 else p_tahun end;
$$;

revoke all on function public._bulan_lalu(integer, integer) from public, anon, authenticated;

-- Insentif aktif periode KPI bulan N-1 milik karyawan; baris kosong (id null) bila tidak ada.
create or replace function public._insentif_slip(p_karyawan_id uuid, p_bulan integer, p_tahun integer)
returns public.insentif
language sql
stable
security definer
set search_path = ''
as $$
  select i.*
  from public.insentif i
  join public.periode_kpi pk on pk.id = i.periode_id
  cross join public._bulan_lalu(p_bulan, p_tahun) bl
  where i.karyawan_id = p_karyawan_id and i.dihapus_pada is null
    and pk.bulan = bl.bulan and pk.tahun = bl.tahun;
$$;

revoke all on function public._insentif_slip(uuid, integer, integer) from public, anon, authenticated;

-- Ada realisasi periode KPI bulan N-1 (untuk "insentif belum digenerate").
create or replace function public._ada_realisasi_bulan_lalu(p_karyawan_id uuid, p_bulan integer, p_tahun integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.realisasi_kpi z
    join public.periode_kpi pk on pk.id = z.periode_id
    cross join public._bulan_lalu(p_bulan, p_tahun) bl
    where z.karyawan_id = p_karyawan_id and pk.bulan = bl.bulan and pk.tahun = bl.tahun);
$$;

revoke all on function public._ada_realisasi_bulan_lalu(uuid, integer, integer) from public, anon, authenticated;

-- HK aktual = jumlah tanggal ada rekap (tidak terhapus) dalam rentang periode gaji (keputusan No. 12).
create or replace function public._hk_rekap(p_karyawan_id uuid, p_mulai date, p_selesai date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct tanggal)::integer from public.rekap_harian
  where karyawan_id = p_karyawan_id and dihapus_pada is null and tanggal between p_mulai and p_selesai;
$$;

revoke all on function public._hk_rekap(uuid, date, date) from public, anon, authenticated;

-- Nilai insentif yang masuk slip: 0 bila tidak ada atau sudah dibayar terpisah (bukan lewat slip ini).
create or replace function public._nilai_insentif_slip(p_i public.insentif, p_slip_id uuid)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_i.id is null then 0
    when p_i.status_bayar = 'sudah' and p_i.dibayar_lewat_slip_id is distinct from p_slip_id then 0
    else p_i.total end;
$$;

revoke all on function public._nilai_insentif_slip(public.insentif, uuid) from public, anon, authenticated;

-- ---------- Hitung slip (internal) ----------
-- Semua komponen dihitung ulang: parameter slip (No. 16), HK otomatis dari periode gaji/rekap kecuali manual,
-- bank karyawan (BCA tanpa biaya transfer), insentif N-1 diambil ulang. PPh 21 tetap dari isian admin.
create or replace function public._hitung_slip(p_slip_id uuid)
returns public.slip_gaji
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s    public.slip_gaji;
  v_pg   public.periode_gaji;
  v_par  public.parameter_gaji;
  v_i    public.insentif;
  v_bank text;
  v_k    jsonb;
  v_ins  bigint;
begin
  select * into v_s from public.slip_gaji where id = p_slip_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  select * into v_pg from public.periode_gaji where id = v_s.periode_gaji_id;
  select * into v_par from public.parameter_gaji where id = v_s.parameter_gaji_id;
  select bank into v_bank from public.profiles where id = v_s.karyawan_id;

  if not v_s.hk_target_manual then
    v_s.hk_target := v_pg.hk_target;
  end if;
  if not v_s.hk_aktual_manual then
    v_s.hk_aktual := public._hk_rekap(v_s.karyawan_id, v_pg.tgl_mulai, v_pg.tgl_selesai);
  end if;

  v_i   := public._insentif_slip(v_s.karyawan_id, v_s.bulan, v_s.tahun);
  v_ins := public._nilai_insentif_slip(v_i, v_s.id);
  v_k   := public._komponen_slip(v_par, v_s.hk_aktual, coalesce(v_bank = 'BCA', false));

  update public.slip_gaji set
    hk_target        = v_s.hk_target,
    hk_aktual        = v_s.hk_aktual,
    insentif_id      = v_i.id,
    gaji_pokok       = (v_k ->> 'gaji_pokok')::bigint,
    uang_bensin      = (v_k ->> 'uang_bensin')::bigint,
    uang_makan       = (v_k ->> 'uang_makan')::bigint,
    tunjangan_tetap  = (v_k ->> 'tunjangan_tetap')::bigint,
    insentif         = v_ins,
    total_penerimaan = (v_k ->> 'total_penerimaan')::bigint + v_ins,
    bpjs_tk          = (v_k ->> 'bpjs_tk')::bigint,
    bpjs_kes         = (v_k ->> 'bpjs_kes')::bigint,
    jaminan          = (v_k ->> 'jaminan')::bigint,
    biaya_transfer   = (v_k ->> 'biaya_transfer')::bigint,
    total_potongan   = (v_k ->> 'total_potongan')::bigint + v_s.pph21,
    diterima         = (v_k ->> 'total_penerimaan')::bigint + v_ins - (v_k ->> 'total_potongan')::bigint - v_s.pph21
  where id = p_slip_id
  returning * into v_s;
  return v_s;
end;
$$;

revoke all on function public._hitung_slip(uuid) from public, anon, authenticated;

-- ---------- Peringatan ----------
-- Hanya untuk admin (motoris: null). Dipakai v_slip_gaji dan generate_slip.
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

-- ---------- Periode gaji: info & simpan ----------
-- Periode tersimpan atau default (belum disimpan) + jumlah slip per status (untuk konfirmasi ubah).
create or replace function public.info_periode_gaji(p_bulan integer, p_tahun integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v   public.periode_gaji;
  v_j jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v from public.periode_gaji where bulan = p_bulan and tahun = p_tahun;
  if not found then
    v := public._periode_gaji_default(p_bulan, p_tahun);
  end if;
  select jsonb_build_object(
    'draft',     count(*) filter (where status = 'draft'),
    'final',     count(*) filter (where status = 'final'),
    'dibayar',   count(*) filter (where status = 'dibayar'),
    'hk_manual', count(*) filter (where status = 'draft' and (hk_target_manual or hk_aktual_manual)))
  into v_j
  from public.slip_gaji where bulan = p_bulan and tahun = p_tahun and dihapus_pada is null;

  return jsonb_build_object(
    'id', v.id, 'bulan', p_bulan, 'tahun', p_tahun, 'tgl_mulai', v.tgl_mulai, 'tgl_selesai', v.tgl_selesai,
    'tanggal_bayar', v.tanggal_bayar, 'hk_target', v.hk_target, 'hk_target_manual', v.hk_target_manual,
    'hk_target_otomatis', public.hitung_hari_kerja(v.tgl_mulai, v.tgl_selesai),
    'tersimpan', v.id is not null, 'jumlah', v_j);
end;
$$;

revoke all on function public.info_periode_gaji(integer, integer) from public, anon;
grant execute on function public.info_periode_gaji(integer, integer) to authenticated;

-- p_hk_target null = otomatis (Senin–Jumat). Slip draft bulan itu dihitung ulang di transaksi yang sama:
-- HK yang tidak manual mengikuti periode baru, HK manual dipertahankan (diberi peringatan di v_slip_gaji).
create or replace function public.simpan_periode_gaji(
  p_bulan integer, p_tahun integer, p_tgl_mulai date, p_tgl_selesai date, p_tanggal_bayar date,
  p_hk_target integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hk      integer;
  v_id      uuid;
  v_slip    uuid;
  v_n       integer := 0;
  v_manual  integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._periode_gaji_default(p_bulan, p_tahun);  -- validasi bulan/tahun
  if p_tgl_mulai is null or p_tgl_selesai is null or p_tanggal_bayar is null then
    raise exception 'Tanggal mulai, selesai, dan tanggal bayar wajib diisi' using errcode = 'P0001';
  end if;
  if p_tgl_selesai < p_tgl_mulai then
    raise exception 'Tanggal selesai harus sama atau sesudah tanggal mulai' using errcode = 'P0001';
  end if;
  if p_hk_target is not null and p_hk_target not between 0 and 31 then
    raise exception 'HK target harus bilangan bulat 0–31' using errcode = 'P0001';
  end if;
  v_hk := coalesce(p_hk_target, public.hitung_hari_kerja(p_tgl_mulai, p_tgl_selesai));
  if v_hk > 31 then
    raise exception 'Rentang periode gaji terlalu panjang (HK target > 31)' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('slip_gaji:' || p_tahun || '-' || p_bulan));
  if exists (select 1 from public.slip_gaji where bulan = p_bulan and tahun = p_tahun
             and dihapus_pada is null and status in ('final', 'dibayar')) then
    raise exception 'Sudah ada slip final/dibayar %; batalkan final dulu untuk mengubah periode gaji',
      public.label_periode(p_bulan, p_tahun) using errcode = 'P0001';
  end if;

  begin
    insert into public.periode_gaji as g (bulan, tahun, tgl_mulai, tgl_selesai, tanggal_bayar, hk_target, hk_target_manual)
    values (p_bulan, p_tahun, p_tgl_mulai, p_tgl_selesai, p_tanggal_bayar, v_hk, p_hk_target is not null)
    on conflict (bulan, tahun) do update set
      tgl_mulai = excluded.tgl_mulai, tgl_selesai = excluded.tgl_selesai, tanggal_bayar = excluded.tanggal_bayar,
      hk_target = excluded.hk_target, hk_target_manual = excluded.hk_target_manual
    returning g.id into v_id;
  exception when exclusion_violation then
    raise exception 'Rentang tanggal bertumpuk dengan periode gaji bulan lain' using errcode = 'P0001';
  end;

  for v_slip in
    select id from public.slip_gaji
    where bulan = p_bulan and tahun = p_tahun and dihapus_pada is null and status = 'draft'
    order by id
  loop
    perform public._hitung_slip(v_slip);
    v_n := v_n + 1;
  end loop;
  select count(*) into v_manual from public.slip_gaji
  where bulan = p_bulan and tahun = p_tahun and dihapus_pada is null and status = 'draft'
    and (hk_target_manual or hk_aktual_manual);

  return jsonb_build_object('id', v_id, 'dihitung_ulang', v_n, 'hk_manual', v_manual);
end;
$$;

revoke all on function public.simpan_periode_gaji(integer, integer, date, date, date, integer) from public, anon;
grant execute on function public.simpan_periode_gaji(integer, integer, date, date, date, integer) to authenticated;

-- ---------- Generate ----------
-- Peserta: motoris aktif + motoris nonaktif yang punya rekap di rentang periode gaji.
-- Yang sudah punya slip aktif bulan itu dilewati.
create or replace function public.generate_slip(p_bulan integer, p_tahun integer, p_karyawan_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_par_id uuid;
  v_pg     public.periode_gaji;
  v_k      record;
  v_s      public.slip_gaji;
  v_p      text;
  v_dibuat integer := 0;
  v_lewat  integer := 0;
  v_peringatan text[] := '{}';
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public._periode_gaji_default(p_bulan, p_tahun);  -- validasi bulan/tahun
  v_par_id := public.parameter_gaji_untuk_bulan(p_bulan, p_tahun);
  if v_par_id is null then
    raise exception 'Parameter gaji untuk slip % belum ada; isi di Setting', public.label_periode(p_bulan, p_tahun)
      using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('slip_gaji:' || p_tahun || '-' || p_bulan));
  select * into v_pg from public.periode_gaji where id = public._pastikan_periode_gaji(p_bulan, p_tahun);

  if p_karyawan_id is not null and not exists (
    select 1 from public.profiles p where p.id = p_karyawan_id and p.role = 'motoris'
      and (p.status = 'aktif' or public._hk_rekap(p.id, v_pg.tgl_mulai, v_pg.tgl_selesai) > 0)) then
    raise exception 'Karyawan bukan motoris aktif dan tidak punya rekap di periode gaji %', public.label_periode(p_bulan, p_tahun)
      using errcode = 'P0002';
  end if;

  for v_k in
    select p.id, p.nama
    from public.profiles p
    where p.role = 'motoris'
      and (p_karyawan_id is null or p.id = p_karyawan_id)
      and (p.status = 'aktif' or public._hk_rekap(p.id, v_pg.tgl_mulai, v_pg.tgl_selesai) > 0)
    order by p.nama, p.id
  loop
    if exists (select 1 from public.slip_gaji where karyawan_id = v_k.id and bulan = p_bulan and tahun = p_tahun
               and dihapus_pada is null) then
      v_lewat := v_lewat + 1;
      continue;
    end if;
    insert into public.slip_gaji (karyawan_id, bulan, tahun, periode_gaji_id, parameter_gaji_id)
    values (v_k.id, p_bulan, p_tahun, v_pg.id, v_par_id)
    returning id into v_s.id;
    v_s := public._hitung_slip(v_s.id);
    v_dibuat := v_dibuat + 1;
    foreach v_p in array coalesce(public._peringatan_slip(v_s), '{}') loop
      v_peringatan := v_peringatan || (v_k.nama || ': ' || v_p);
    end loop;
  end loop;

  return jsonb_build_object('dibuat', v_dibuat, 'dilewati', v_lewat, 'peringatan', to_jsonb(v_peringatan));
end;
$$;

revoke all on function public.generate_slip(integer, integer, uuid) from public, anon;
grant execute on function public.generate_slip(integer, integer, uuid) to authenticated;

-- ---------- Ubah draft ----------
-- HK null = otomatis (ikut periode gaji / rekap); diisi = manual. Semua komponen dihitung ulang (insentif diambil ulang).
create or replace function public.ubah_slip_draft(p_id uuid, p_hk_target integer, p_hk_aktual integer, p_pph21 bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.slip_gaji;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v_s from public.slip_gaji where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_s.status <> 'draft' then
    raise exception 'Hanya slip draft yang bisa diubah' using errcode = 'P0001';
  end if;
  if p_hk_target is not null and p_hk_target not between 0 and 31 then
    raise exception 'HK target harus bilangan bulat 0–31' using errcode = 'P0001';
  end if;
  if p_hk_aktual is not null and p_hk_aktual not between 0 and 31 then
    raise exception 'HK aktual harus bilangan bulat 0–31' using errcode = 'P0001';
  end if;
  if p_pph21 is null or p_pph21 < 0 or p_pph21 > 1000000000000 then
    raise exception 'PPh 21 harus bilangan bulat ≥ 0' using errcode = 'P0001';
  end if;

  update public.slip_gaji set
    hk_target_manual = p_hk_target is not null,
    hk_target        = coalesce(p_hk_target, hk_target),
    hk_aktual_manual = p_hk_aktual is not null,
    hk_aktual        = coalesce(p_hk_aktual, hk_aktual),
    pph21            = p_pph21,
    -- Total disesuaikan sementara agar constraint terpenuhi; _hitung_slip menghitung semuanya.
    total_potongan   = total_potongan - pph21 + p_pph21,
    diterima         = diterima + pph21 - p_pph21
  where id = p_id;
  perform public._hitung_slip(p_id);
end;
$$;

revoke all on function public.ubah_slip_draft(uuid, integer, integer, bigint) from public, anon;
grant execute on function public.ubah_slip_draft(uuid, integer, integer, bigint) to authenticated;

-- ---------- Finalkan (semua atau tidak sama sekali) ----------
create or replace function public.finalkan_slip(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_s     public.slip_gaji;
  v_i     public.insentif;
  v_nama  text;
  v_bl    record;
  v_n     integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) = 0 then
    raise exception 'Pilih minimal satu slip' using errcode = 'P0001';
  end if;

  for v_id in select distinct x from unnest(p_ids) x where x is not null order by 1 loop
    select * into v_s from public.slip_gaji where id = v_id and dihapus_pada is null for update;
    if not found then
      raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
    end if;
    select nama into v_nama from public.profiles where id = v_s.karyawan_id;
    if v_s.status <> 'draft' then
      raise exception 'Slip % % bukan draft', v_nama, public.label_periode(v_s.bulan, v_s.tahun) using errcode = 'P0001';
    end if;
    select * into v_bl from public._bulan_lalu(v_s.bulan, v_s.tahun);
    v_i := public._insentif_slip(v_s.karyawan_id, v_s.bulan, v_s.tahun);
    if v_i.id is null and public._ada_realisasi_bulan_lalu(v_s.karyawan_id, v_s.bulan, v_s.tahun) then
      raise exception 'Insentif % % belum digenerate', public.label_periode(v_bl.bulan, v_bl.tahun), v_nama
        using errcode = 'P0001';
    end if;
    -- Insentif yang dibayar terpisah masuk slip 0, jadi kedaluwarsa tidak berpengaruh.
    if v_i.id is not null
       and not (v_i.status_bayar = 'sudah' and v_i.dibayar_lewat_slip_id is distinct from v_id)
       and public.insentif_kedaluwarsa(v_i) then
      raise exception 'Insentif % % kedaluwarsa, generate ulang dulu', public.label_periode(v_bl.bulan, v_bl.tahun), v_nama
        using errcode = 'P0001';
    end if;
    perform public._hitung_slip(v_id);
    update public.slip_gaji set status = 'final', final_pada = now() where id = v_id;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Pilih minimal satu slip' using errcode = 'P0001';
  end if;
  return v_n;
end;
$$;

revoke all on function public.finalkan_slip(uuid[]) from public, anon;
grant execute on function public.finalkan_slip(uuid[]) to authenticated;

-- ---------- Batal final ----------
create or replace function public.batal_final(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.slip_gaji;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);
  select * into v_s from public.slip_gaji where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_s.status = 'dibayar' then
    raise exception 'Slip sudah dibayar; batalkan pembayaran dulu' using errcode = 'P0001';
  end if;
  if v_s.status <> 'final' then
    raise exception 'Slip ini belum final' using errcode = 'P0001';
  end if;
  update public.slip_gaji set status = 'draft', final_pada = null where id = p_id;
end;
$$;

revoke all on function public.batal_final(uuid, text) from public, anon;
grant execute on function public.batal_final(uuid, text) to authenticated;

-- ---------- Tandai dibayar (semua atau tidak sama sekali) ----------
-- p_tanggal null = least(tanggal bayar periode gaji, hari ini). Insentif terkait yang masih 'belum' ikut ditandai 'sudah'
-- (dibayar_lewat_slip_id = slip); insentif yang dibayar terpisah tidak diubah.
create or replace function public.tandai_slip_dibayar(p_ids uuid[], p_tanggal date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id      uuid;
  v_s       public.slip_gaji;
  v_tanggal date;
  v_nama    text;
  v_n       integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) = 0 then
    raise exception 'Pilih minimal satu slip' using errcode = 'P0001';
  end if;

  for v_id in select distinct x from unnest(p_ids) x where x is not null order by 1 loop
    select * into v_s from public.slip_gaji where id = v_id and dihapus_pada is null for update;
    if not found then
      raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
    end if;
    select nama into v_nama from public.profiles where id = v_s.karyawan_id;
    if v_s.status <> 'final' then
      raise exception 'Slip % % harus final sebelum ditandai dibayar', v_nama, public.label_periode(v_s.bulan, v_s.tahun)
        using errcode = 'P0001';
    end if;
    -- Default: tanggal bayar periode gaji, atau hari ini bila tanggal bayar belum tiba.
    v_tanggal := coalesce(p_tanggal, least((select tanggal_bayar from public.periode_gaji where id = v_s.periode_gaji_id),
                                           public.hari_ini_jakarta()));
    if v_tanggal > public.hari_ini_jakarta() then
      raise exception 'Tanggal bayar % di masa depan; pilih tanggal hari ini atau sebelumnya', to_char(v_tanggal, 'DD-MM-YYYY')
        using errcode = 'P0001';
    end if;
    update public.slip_gaji set status = 'dibayar', dibayar_pada = v_tanggal where id = v_id;
    if v_s.insentif_id is not null then
      update public.insentif set status_bayar = 'sudah', dibayar_pada = v_tanggal, dibayar_lewat_slip_id = v_id
      where id = v_s.insentif_id and status_bayar = 'belum';
    end if;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Pilih minimal satu slip' using errcode = 'P0001';
  end if;
  return v_n;
end;
$$;

revoke all on function public.tandai_slip_dibayar(uuid[], date) from public, anon;
grant execute on function public.tandai_slip_dibayar(uuid[], date) to authenticated;

-- ---------- Batal dibayar ----------
create or replace function public.batal_slip_dibayar(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.slip_gaji;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);
  select * into v_s from public.slip_gaji where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_s.status <> 'dibayar' then
    raise exception 'Slip ini belum dibayar' using errcode = 'P0001';
  end if;
  update public.insentif set status_bayar = 'belum', dibayar_pada = null, dibayar_lewat_slip_id = null
  where dibayar_lewat_slip_id = p_id;
  update public.slip_gaji set status = 'final', dibayar_pada = null where id = p_id;
end;
$$;

revoke all on function public.batal_slip_dibayar(uuid, text) from public, anon;
grant execute on function public.batal_slip_dibayar(uuid, text) to authenticated;

-- ---------- Hapus (soft delete, hanya draft) ----------
create or replace function public.hapus_slip(p_id uuid, p_alasan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.slip_gaji;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform set_config('app.alasan', public.alasan_wajib(p_alasan), true);
  select * into v_s from public.slip_gaji where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_s.status <> 'draft' then
    raise exception 'Hanya slip draft yang bisa dihapus' using errcode = 'P0001';
  end if;
  update public.slip_gaji set dihapus_pada = now() where id = p_id;
end;
$$;

revoke all on function public.hapus_slip(uuid, text) from public, anon;
grant execute on function public.hapus_slip(uuid, text) to authenticated;

-- PDF dibuat Server Action (sesi admin) setelah slip dibayar; hanya kolom pdf_path yang ditulis.
create or replace function public.simpan_pdf_slip(p_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.slip_gaji;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v_s from public.slip_gaji where id = p_id and dihapus_pada is null for update;
  if not found then
    raise exception 'Slip gaji tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_s.status <> 'dibayar' then
    raise exception 'PDF hanya disimpan untuk slip yang sudah dibayar' using errcode = 'P0001';
  end if;
  if p_path is distinct from v_s.karyawan_id || '/' || v_s.id || '.pdf' then
    raise exception 'Path PDF tidak sesuai' using errcode = 'P0001';
  end if;
  update public.slip_gaji set pdf_path = p_path where id = p_id;
end;
$$;

revoke all on function public.simpan_pdf_slip(uuid, text) from public, anon;
grant execute on function public.simpan_pdf_slip(uuid, text) to authenticated;

-- ---------- Menu Insentif (0020): tolak bila dipakai slip final/dibayar ----------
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
  v_slip  text;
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
    v_slip := public._slip_pemakai_insentif(v_id, false);
    if v_slip is not null then
      raise exception 'Insentif % % dipakai slip gaji %; ubah lewat slip', v_nama, public.label_periode(v_p.bulan, v_p.tahun), v_slip
        using errcode = 'P0001';
    end if;
    if v_p.tgl_selesai >= public.hari_ini_jakarta() then
      raise exception 'Periode % belum selesai; insentif belum bisa dibayar', public.label_periode(v_p.bulan, v_p.tahun)
        using errcode = 'P0001';
    end if;
    if public.insentif_kedaluwarsa(v_i) then
      raise exception 'Realisasi % % berubah, generate ulang dulu', v_nama, public.label_periode(v_p.bulan, v_p.tahun)
        using errcode = 'P0001';
    end if;
    update public.insentif set status_bayar = 'sudah', dibayar_pada = p_tanggal, dibayar_lewat_slip_id = null where id = v_id;
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise exception 'Pilih minimal satu insentif' using errcode = 'P0001';
  end if;
  return v_n;
end;
$$;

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

  update public.insentif set status_bayar = 'belum', dibayar_pada = null, dibayar_lewat_slip_id = null where id = p_id;
end;
$$;

-- ---------- Aset slip (gambar header, footer, tanda tangan) ----------
alter table public.setting_umum
  add column gambar_header_path text,
  add column gambar_footer_path text,
  add column gambar_ttd_path    text;

comment on column public.setting_umum.gambar_header_path is 'Path objek di bucket private aset-slip (gambar header slip).';
comment on column public.setting_umum.gambar_footer_path is 'Path objek di bucket private aset-slip (gambar footer slip).';
comment on column public.setting_umum.gambar_ttd_path    is 'Path objek di bucket private aset-slip (tanda tangan pimpinan).';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aset-slip', 'aset-slip', false, 1048576, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy aset_slip_admin on storage.objects
  for all to authenticated
  using (bucket_id = 'aset-slip' and (select public.is_admin()))
  with check (bucket_id = 'aset-slip' and (select public.is_admin()));
