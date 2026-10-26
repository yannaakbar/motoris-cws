-- =============================================================
-- 0003_produk.sql
-- Master produk + riwayat harga (modul 4.6).
-- =============================================================

create table public.produk (
  id               uuid primary key default gen_random_uuid(),
  kode             text not null unique
                     check (kode = upper(trim(kode)) and kode <> ''),
  nama             text not null check (length(trim(nama)) > 0),
  nama_cetak       text,
  kategori         public.kategori_produk not null,
  satuan           public.satuan_produk not null default 'bks',
  isi_per_bal      integer check (isi_per_bal > 0),
  is_flat          boolean not null default false,
  flat_per_motoris integer check (flat_per_motoris >= 0),
  peran_kpi        public.peran_kpi_produk,
  urutan           integer not null default 0,
  is_active        boolean not null default true,
  dibuat_pada      timestamptz not null default now(),
  diubah_pada      timestamptz not null default now()
);

comment on column public.produk.nama_cetak       is 'Nama brand di cetak bon/setoran, mis. D SUPER 12. Null = pakai nama.';
comment on column public.produk.isi_per_bal      is 'Isi per bal dalam bks (200 atau 100). 1 slop = 10 bks.';
comment on column public.produk.is_flat          is 'Produk flat: stok awal cetak = flat_per_motoris × jumlah motoris yang di-generate.';
comment on column public.produk.peran_kpi        is 'gdp = EC-nya dihitung sebagai EC GDP; kopi = QTY-nya dihitung sebagai KPI Kopi. Menggantikan indeks kolom tetap v1.3.';
comment on column public.produk.urutan           is 'Urutan tampil di form rekap, export, dan cetak.';

create index produk_kategori_aktif_idx on public.produk (kategori, is_active, urutan);

create trigger produk_set_diubah_pada
  before update on public.produk
  for each row execute function public.set_diubah_pada();

-- ---------- Riwayat harga ----------
create table public.produk_harga (
  id            uuid primary key default gen_random_uuid(),
  produk_id     uuid not null references public.produk (id) on delete restrict,
  harga         bigint not null check (harga >= 0),
  berlaku_mulai date not null,
  dibuat_oleh   uuid references public.profiles (id) default auth.uid(),
  dibuat_pada   timestamptz not null default now(),
  unique (produk_id, berlaku_mulai)
);

comment on table public.produk_harga is 'Harga dalam Rupiah (integer). Harga lama tidak diubah; perubahan = baris baru dengan berlaku_mulai.';

create index produk_harga_lookup_idx on public.produk_harga (produk_id, berlaku_mulai desc);

-- Harga yang berlaku untuk produk pada tanggal tertentu (null bila belum ada harga).
create or replace function public.harga_produk_pada(p_produk_id uuid, p_tanggal date)
returns bigint
language sql
stable
set search_path = ''
as $$
  select ph.harga
  from public.produk_harga ph
  where ph.produk_id = p_produk_id
    and ph.berlaku_mulai <= p_tanggal
  order by ph.berlaku_mulai desc
  limit 1;
$$;

-- Produk dengan harga yang berlaku hari ini (WIB).
create view public.v_produk_harga_berlaku
with (security_invoker = true) as
select
  p.*,
  public.harga_produk_pada(p.id, public.hari_ini_jakarta()) as harga_berlaku
from public.produk p;

-- ---------- RLS ----------
alter table public.produk       enable row level security;
alter table public.produk_harga enable row level security;

-- Semua user login boleh membaca (form rekap & riwayat butuh produk nonaktif juga).
create policy produk_select on public.produk
  for select to authenticated
  using ((select public.is_pengguna_aktif()));

create policy produk_insert_admin on public.produk
  for insert to authenticated with check ((select public.is_admin()));

create policy produk_update_admin on public.produk
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy produk_harga_select on public.produk_harga
  for select to authenticated
  using ((select public.is_pengguna_aktif()));

create policy produk_harga_insert_admin on public.produk_harga
  for insert to authenticated with check ((select public.is_admin()));

-- Koreksi salah ketik harga diizinkan untuk admin (tercatat di audit_log).
create policy produk_harga_update_admin on public.produk_harga
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
