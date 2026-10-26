-- =============================================================
-- 0004_periode_dan_target.sql
-- Periode KPI (4.8) dan Target KPI (4.9).
-- =============================================================

create table public.periode_kpi (
  id               uuid primary key default gen_random_uuid(),
  bulan            smallint not null check (bulan between 1 and 12),
  tahun            smallint not null check (tahun between 2020 and 2100),
  tgl_mulai        date not null,
  tgl_selesai      date not null,
  hk_target        integer not null default 0 check (hk_target >= 0),
  hk_target_manual boolean not null default false,
  status           public.status_periode not null default 'aktif',
  dibuat_pada      timestamptz not null default now(),
  diubah_pada      timestamptz not null default now(),
  constraint periode_kpi_rentang_valid check (tgl_selesai >= tgl_mulai),
  constraint periode_kpi_bulan_tahun_unik unique (bulan, tahun),
  -- Rentang periode tidak boleh bertumpuk: satu tanggal rekap = maksimal satu periode.
  constraint periode_kpi_tidak_bertumpuk
    exclude using gist (daterange(tgl_mulai, tgl_selesai, '[]') with &&)
);

comment on column public.periode_kpi.hk_target_manual is 'false = hk_target dihitung otomatis (Senin–Jumat); true = disesuaikan admin (libur nasional).';

-- Hanya satu periode Aktif pada satu waktu.
create unique index periode_kpi_satu_aktif_idx
  on public.periode_kpi ((true)) where status = 'aktif';

create index periode_kpi_tanggal_idx on public.periode_kpi (tgl_mulai, tgl_selesai);

create or replace function public.periode_kpi_isi_hk_target()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.hk_target_manual then
    new.hk_target := public.hitung_hari_kerja(new.tgl_mulai, new.tgl_selesai);
  end if;
  return new;
end;
$$;

create trigger periode_kpi_isi_hk_target
  before insert or update of tgl_mulai, tgl_selesai, hk_target, hk_target_manual
  on public.periode_kpi
  for each row execute function public.periode_kpi_isi_hk_target();

create trigger periode_kpi_set_diubah_pada
  before update on public.periode_kpi
  for each row execute function public.set_diubah_pada();

-- Periode yang mencakup suatu tanggal (null bila tidak ada).
create or replace function public.periode_untuk_tanggal(p_tanggal date)
returns uuid
language sql
stable
set search_path = ''
as $$
  select id from public.periode_kpi
  where p_tanggal between tgl_mulai and tgl_selesai
  limit 1;
$$;

-- ---------- Target KPI ----------
create table public.target_kpi (
  id           uuid primary key default gen_random_uuid(),
  periode_id   uuid not null references public.periode_kpi (id) on delete restrict,
  karyawan_id  uuid not null references public.profiles (id) on delete restrict,
  ec_p1        numeric(10,2) not null default 0 check (ec_p1  >= 0),
  ec_p2        numeric(10,2) not null default 0 check (ec_p2  >= 0),
  ec_gdp       numeric(10,2) not null default 0 check (ec_gdp >= 0),
  omset        numeric(10,2) not null default 0 check (omset  >= 0),
  call         numeric(10,2) not null default 0 check (call   >= 0),
  kopi         numeric(12,2) not null default 0 check (kopi   >= 0),
  hk           integer       not null default 0 check (hk     >= 0),
  dibuat_pada  timestamptz not null default now(),
  diubah_pada  timestamptz not null default now(),
  dihapus_pada timestamptz
);

comment on table public.target_kpi is 'EC P1/P2/GDP, Omset (bks), Call = target rata-rata per hari. Kopi = target total periode. HK = hari kerja.';

create unique index target_kpi_periode_karyawan_unik
  on public.target_kpi (periode_id, karyawan_id) where dihapus_pada is null;

create index target_kpi_karyawan_idx on public.target_kpi (karyawan_id);

create trigger target_kpi_set_diubah_pada
  before update on public.target_kpi
  for each row execute function public.set_diubah_pada();

-- ---------- RLS ----------
alter table public.periode_kpi enable row level security;
alter table public.target_kpi  enable row level security;

create policy periode_kpi_select on public.periode_kpi
  for select to authenticated
  using ((select public.is_pengguna_aktif()));

create policy periode_kpi_insert_admin on public.periode_kpi
  for insert to authenticated with check ((select public.is_admin()));

create policy periode_kpi_update_admin on public.periode_kpi
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Hapus periode hanya bila belum dipakai target/realisasi (dijaga FK restrict).
create policy periode_kpi_delete_admin on public.periode_kpi
  for delete to authenticated using ((select public.is_admin()));

create policy target_kpi_select on public.target_kpi
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and dihapus_pada is null and (select public.is_pengguna_aktif()))
  );

create policy target_kpi_insert_admin on public.target_kpi
  for insert to authenticated with check ((select public.is_admin()));

-- Soft delete = update dihapus_pada; tidak ada policy DELETE.
create policy target_kpi_update_admin on public.target_kpi
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
