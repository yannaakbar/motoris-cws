-- =============================================================
-- 0007_outlet.sql
-- Manajemen outlet (4.14), cek outlet (4.15), kunjungan (Fase 3).
-- Foto disimpan di Cloudflare R2; kolom foto_path berisi object key R2.
-- =============================================================

create table public.outlet (
  id            uuid primary key default gen_random_uuid(),
  zona          text,
  sektor        text,
  kode_outlet   text,
  nama_outlet   text not null check (length(trim(nama_outlet)) > 0),
  alamat_outlet text,
  lat           double precision check (lat between -90  and 90),
  lng           double precision check (lng between -180 and 180),
  foto_path     text,
  status        public.status_aktif not null default 'aktif',
  dibuat_pada   timestamptz not null default now(),
  diubah_pada   timestamptz not null default now(),
  diubah_oleh   uuid references public.profiles (id),
  constraint outlet_koordinat_lengkap check ((lat is null) = (lng is null))
);

comment on table public.outlet is 'Dari sheet data_outlet (Maping Outlet). id = uuid dari sheet. Hapus = status nonaktif.';
comment on column public.outlet.foto_path is 'Object key di Cloudflare R2.';

create index outlet_kode_idx         on public.outlet (kode_outlet);
create index outlet_zona_sektor_idx  on public.outlet (zona, sektor);
create index outlet_status_idx       on public.outlet (status);
create index outlet_nama_trgm_idx    on public.outlet using gin (nama_outlet extensions.gin_trgm_ops);
create index outlet_kode_trgm_idx    on public.outlet using gin (kode_outlet extensions.gin_trgm_ops);

create or replace function public.outlet_catat_pengubah()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.diubah_pada := now();
  new.diubah_oleh := coalesce(auth.uid(), new.diubah_oleh);
  return new;
end;
$$;

create trigger outlet_catat_pengubah
  before insert or update on public.outlet
  for each row execute function public.outlet_catat_pengubah();

-- ---------- Cek outlet ----------
create table public.cek_outlet (
  id              uuid primary key default gen_random_uuid(),
  nama            text not null check (length(trim(nama)) > 0),
  tanggal_rencana date not null,
  dibuat_oleh     uuid not null references public.profiles (id) default auth.uid(),
  status          public.status_cek_outlet not null default 'rencana',
  dibuat_pada     timestamptz not null default now(),
  diubah_pada     timestamptz not null default now()
);

create index cek_outlet_tanggal_idx on public.cek_outlet (tanggal_rencana desc);

create trigger cek_outlet_set_diubah_pada
  before update on public.cek_outlet
  for each row execute function public.set_diubah_pada();

create table public.cek_outlet_item (
  id             uuid primary key default gen_random_uuid(),
  cek_outlet_id  uuid not null references public.cek_outlet (id) on delete cascade,
  outlet_id      uuid not null references public.outlet (id) on delete restrict,
  urutan         integer not null default 0,
  status         public.status_item_cek not null default 'belum',
  catatan_temuan text,
  foto_path      text,
  lat            double precision check (lat between -90  and 90),
  lng            double precision check (lng between -180 and 180),
  dicek_pada     timestamptz,
  dicek_oleh     uuid references public.profiles (id),
  constraint cek_outlet_item_unik unique (cek_outlet_id, outlet_id),
  constraint cek_outlet_item_waktu_cek check ((status = 'belum') = (dicek_pada is null))
);

comment on column public.cek_outlet_item.foto_path is 'Object key R2. Foto ini juga dijadikan foto utama outlet oleh server.';

create index cek_outlet_item_outlet_idx on public.cek_outlet_item (outlet_id, dicek_pada desc);
create index cek_outlet_item_urutan_idx on public.cek_outlet_item (cek_outlet_id, urutan);

-- ---------- Kunjungan (Fase 3) ----------
create table public.kunjungan (
  id            uuid primary key default gen_random_uuid(),
  outlet_id     uuid not null references public.outlet (id) on delete restrict,
  karyawan_id   uuid not null references public.profiles (id) on delete restrict,
  waktu         timestamptz not null default now(),
  lat           double precision check (lat between -90  and 90),
  lng           double precision check (lng between -180 and 180),
  foto_path     text,
  ada_transaksi boolean not null default false
);

create index kunjungan_karyawan_waktu_idx on public.kunjungan (karyawan_id, waktu desc);
create index kunjungan_outlet_idx         on public.kunjungan (outlet_id, waktu desc);

-- ---------- RLS: outlet & cek outlet khusus admin ----------
alter table public.outlet          enable row level security;
alter table public.cek_outlet      enable row level security;
alter table public.cek_outlet_item enable row level security;
alter table public.kunjungan       enable row level security;

create policy outlet_admin on public.outlet
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy cek_outlet_admin on public.cek_outlet
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy cek_outlet_item_admin on public.cek_outlet_item
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy kunjungan_select on public.kunjungan
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and (select public.is_pengguna_aktif()))
  );

create policy kunjungan_write_admin on public.kunjungan
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
