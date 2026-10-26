-- =============================================================
-- 0006_realisasi_insentif_gaji.sql
-- Realisasi KPI (4.10), aturan insentif & parameter gaji (4.11),
-- insentif (4.12), slip gaji (4.13), setting umum.
-- =============================================================

-- ---------- Realisasi KPI ----------
create table public.realisasi_kpi (
  id           uuid primary key default gen_random_uuid(),
  periode_id   uuid not null references public.periode_kpi (id) on delete restrict,
  karyawan_id  uuid not null references public.profiles (id) on delete restrict,
  ec_p1        numeric(10,2) not null default 0,
  ec_p2        numeric(10,2) not null default 0,
  ec_gdp       numeric(10,2) not null default 0,
  omset        numeric(10,2) not null default 0,
  call         numeric(10,2) not null default 0,
  kopi         numeric(12,2) not null default 0,
  hk_aktual    integer       not null default 0 check (hk_aktual >= 0),
  status_kpi   public.status_kpi not null default 'target_tidak_ada',
  is_override  boolean not null default false,
  alasan       text,
  dihitung_pada timestamptz not null default now(),
  diubah_oleh  uuid references public.profiles (id),
  diubah_pada  timestamptz not null default now(),
  constraint realisasi_kpi_periode_karyawan_unik unique (periode_id, karyawan_id),
  constraint realisasi_kpi_override_wajib_alasan
    check (not is_override or length(trim(coalesce(alasan, ''))) > 0)
);

comment on table public.realisasi_kpi is 'Dihitung server dari rekap_harian dalam rentang periode. EC/Omset/Call = rata-rata per HK aktual (2 desimal); Kopi = total QTY; status dihitung server.';
comment on column public.realisasi_kpi.is_override is 'true = angka diinput manual admin; hitung ulang otomatis tidak menimpa baris ini.';

create index realisasi_kpi_karyawan_idx on public.realisasi_kpi (karyawan_id);

create trigger realisasi_kpi_set_diubah_pada
  before update on public.realisasi_kpi
  for each row execute function public.set_diubah_pada();

-- ---------- Aturan insentif ----------
create table public.aturan_insentif (
  id          uuid primary key default gen_random_uuid(),
  periode_id  uuid references public.periode_kpi (id) on delete cascade,
  kpi         public.kode_kpi not null,
  nominal     bigint  not null default 0 check (nominal >= 0),
  is_penentu  boolean not null default false,
  dibuat_pada timestamptz not null default now(),
  diubah_pada timestamptz not null default now(),
  constraint aturan_insentif_periode_kpi_unik unique nulls not distinct (periode_id, kpi)
);

comment on table public.aturan_insentif is 'periode_id null = aturan default. Aturan khusus periode menimpa default per KPI. is_penentu = KPI yang menentukan LOLOS/GUGUR.';

create trigger aturan_insentif_set_diubah_pada
  before update on public.aturan_insentif
  for each row execute function public.set_diubah_pada();

-- ---------- Insentif ----------
create table public.insentif (
  id              uuid primary key default gen_random_uuid(),
  periode_id      uuid not null references public.periode_kpi (id) on delete restrict,
  karyawan_id     uuid not null references public.profiles (id) on delete restrict,
  status_kpi      public.status_kpi not null,
  insentif_ec_p1  bigint not null default 0 check (insentif_ec_p1  >= 0),
  insentif_ec_p2  bigint not null default 0 check (insentif_ec_p2  >= 0),
  insentif_ec_gdp bigint not null default 0 check (insentif_ec_gdp >= 0),
  insentif_omset  bigint not null default 0 check (insentif_omset  >= 0),
  insentif_call   bigint not null default 0 check (insentif_call   >= 0),
  insentif_kopi   bigint not null default 0 check (insentif_kopi   >= 0),
  insentif_hk     bigint not null default 0 check (insentif_hk     >= 0),
  total           bigint not null default 0,
  status_bayar    public.status_bayar not null default 'belum',
  dibayar_pada    date,
  dibuat_pada     timestamptz not null default now(),
  diubah_pada     timestamptz not null default now(),
  dihapus_pada    timestamptz,
  constraint insentif_total_konsisten check (
    total = insentif_ec_p1 + insentif_ec_p2 + insentif_ec_gdp + insentif_omset
          + insentif_call + insentif_kopi + insentif_hk
  ),
  constraint insentif_tanggal_bayar_konsisten
    check ((status_bayar = 'sudah') = (dibayar_pada is not null))
);

create unique index insentif_periode_karyawan_unik
  on public.insentif (periode_id, karyawan_id) where dihapus_pada is null;

create index insentif_karyawan_idx on public.insentif (karyawan_id);

create trigger insentif_set_diubah_pada
  before update on public.insentif
  for each row execute function public.set_diubah_pada();

-- ---------- Parameter gaji ----------
create table public.parameter_gaji (
  id                     uuid primary key default gen_random_uuid(),
  berlaku_mulai          date not null unique,
  gaji_pokok_harian      bigint not null check (gaji_pokok_harian  >= 0),
  uang_bensin_harian     bigint not null check (uang_bensin_harian >= 0),
  uang_makan_harian      bigint not null check (uang_makan_harian  >= 0),
  tunjangan_tetap        bigint not null check (tunjangan_tetap    >= 0),
  dasar_upah_bpjs        bigint not null check (dasar_upah_bpjs    >= 0),
  persen_bpjs_tk         numeric(5,2) not null check (persen_bpjs_tk  between 0 and 100),
  persen_bpjs_kes        numeric(5,2) not null check (persen_bpjs_kes between 0 and 100),
  jaminan                bigint not null check (jaminan >= 0),
  biaya_transfer_non_bca bigint not null check (biaya_transfer_non_bca >= 0),
  dibuat_oleh            uuid references public.profiles (id) default auth.uid(),
  dibuat_pada            timestamptz not null default now(),
  -- Berlaku per bulan penuh agar jelas setting mana yang dipakai slip bulan N.
  constraint parameter_gaji_awal_bulan check (extract(day from berlaku_mulai) = 1)
);

comment on table public.parameter_gaji is 'Perubahan = baris baru. Slip bulan N memakai baris dengan berlaku_mulai terbaru ≤ tanggal 1 bulan N.';

create or replace function public.parameter_gaji_untuk_bulan(p_bulan integer, p_tahun integer)
returns uuid
language sql
stable
set search_path = ''
as $$
  select id from public.parameter_gaji
  where berlaku_mulai <= make_date(p_tahun, p_bulan, 1)
  order by berlaku_mulai desc
  limit 1;
$$;

-- ---------- Slip gaji ----------
create table public.slip_gaji (
  id                uuid primary key default gen_random_uuid(),
  karyawan_id       uuid not null references public.profiles (id) on delete restrict,
  bulan             smallint not null check (bulan between 1 and 12),
  tahun             smallint not null check (tahun between 2020 and 2100),
  insentif_id       uuid references public.insentif (id) on delete restrict,
  parameter_gaji_id uuid not null references public.parameter_gaji (id) on delete restrict,
  hk_target         integer not null default 0 check (hk_target >= 0),
  hk_aktual         integer not null default 0 check (hk_aktual >= 0),
  -- Penerimaan
  gaji_pokok        bigint not null default 0,
  uang_bensin       bigint not null default 0,
  uang_makan        bigint not null default 0,
  tunjangan_tetap   bigint not null default 0,
  insentif          bigint not null default 0,
  total_penerimaan  bigint not null default 0,
  -- Potongan
  pph21             bigint not null default 0 check (pph21 >= 0),
  bpjs_tk           bigint not null default 0,
  bpjs_kes          bigint not null default 0,
  jaminan           bigint not null default 0,
  biaya_transfer    bigint not null default 0,
  total_potongan    bigint not null default 0,
  diterima          bigint not null default 0,
  status            public.status_slip not null default 'draft',
  final_pada        timestamptz,
  dibayar_pada      date,
  pdf_path          text,
  dibuat_pada       timestamptz not null default now(),
  diubah_pada       timestamptz not null default now(),
  dihapus_pada      timestamptz,
  constraint slip_gaji_total_penerimaan check (
    total_penerimaan = gaji_pokok + uang_bensin + uang_makan + tunjangan_tetap + insentif
  ),
  constraint slip_gaji_total_potongan check (
    total_potongan = pph21 + bpjs_tk + bpjs_kes + jaminan + biaya_transfer
  ),
  constraint slip_gaji_diterima check (diterima = total_penerimaan - total_potongan),
  constraint slip_gaji_tanggal_bayar check ((status = 'dibayar') = (dibayar_pada is not null))
);

comment on column public.slip_gaji.insentif_id is 'Insentif periode bulan N-1.';
comment on column public.slip_gaji.status      is 'draft → final → dibayar. Motoris hanya melihat slip berstatus dibayar.';
comment on column public.slip_gaji.pdf_path    is 'Path objek di bucket private slip-gaji: <karyawan_id>/<slip_id>.pdf';

create unique index slip_gaji_karyawan_bulan_unik
  on public.slip_gaji (karyawan_id, tahun, bulan) where dihapus_pada is null;

create unique index slip_gaji_insentif_unik
  on public.slip_gaji (insentif_id) where insentif_id is not null and dihapus_pada is null;

create trigger slip_gaji_set_diubah_pada
  before update on public.slip_gaji
  for each row execute function public.set_diubah_pada();

-- ---------- Setting umum (satu baris) ----------
create table public.setting_umum (
  id               smallint primary key default 1 check (id = 1),
  nama_pgl         text,
  produk_nplus_id  uuid references public.produk (id) on delete restrict,
  nama_pimpinan    text,
  jabatan_pimpinan text,
  diubah_oleh      uuid references public.profiles (id),
  diubah_pada      timestamptz not null default now()
);

comment on column public.setting_umum.produk_nplus_id is 'Produk yang stoknya dipotong oleh input N+ di rekap harian.';

create trigger setting_umum_set_diubah_pada
  before update on public.setting_umum
  for each row execute function public.set_diubah_pada();

-- ---------- RLS ----------
alter table public.realisasi_kpi   enable row level security;
alter table public.aturan_insentif enable row level security;
alter table public.insentif        enable row level security;
alter table public.parameter_gaji  enable row level security;
alter table public.slip_gaji       enable row level security;
alter table public.setting_umum    enable row level security;

create policy realisasi_kpi_select on public.realisasi_kpi
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and (select public.is_pengguna_aktif()))
  );

create policy realisasi_kpi_write_admin on public.realisasi_kpi
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy aturan_insentif_admin on public.aturan_insentif
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy insentif_select on public.insentif
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and dihapus_pada is null and (select public.is_pengguna_aktif()))
  );

create policy insentif_insert_admin on public.insentif
  for insert to authenticated with check ((select public.is_admin()));

create policy insentif_update_admin on public.insentif
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy parameter_gaji_admin on public.parameter_gaji
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Visibilitas slip dari status slip itu sendiri (perbaikan temuan #10).
create policy slip_gaji_select on public.slip_gaji
  for select to authenticated
  using (
    (select public.is_admin())
    or (
      karyawan_id = (select auth.uid())
      and status = 'dibayar'
      and dihapus_pada is null
      and (select public.is_pengguna_aktif())
    )
  );

create policy slip_gaji_insert_admin on public.slip_gaji
  for insert to authenticated with check ((select public.is_admin()));

create policy slip_gaji_update_admin on public.slip_gaji
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Motoris perlu label produk N+ di form rekap; nama PGL tidak sensitif.
create policy setting_umum_select on public.setting_umum
  for select to authenticated
  using ((select public.is_pengguna_aktif()));

create policy setting_umum_update_admin on public.setting_umum
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
