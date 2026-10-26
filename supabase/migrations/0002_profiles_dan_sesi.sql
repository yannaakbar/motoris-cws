-- =============================================================
-- 0002_profiles_dan_sesi.sql
-- profiles (pengganti sheet Users + Karyawan), helper role,
-- pembuatan profil otomatis, tabel sesi aktif & percobaan login.
-- =============================================================

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete restrict,
  id_karyawan          text unique,
  nama                 text not null check (length(trim(nama)) > 0),
  email                text,
  role                 public.peran_pengguna not null default 'motoris',
  dso                  text,
  jabatan              text,
  no_hp                text,
  tanggal_masuk        date,
  status               public.status_aktif not null default 'aktif',
  bank                 text,
  no_rek               text,
  wajib_ganti_password boolean not null default true,
  dibuat_pada          timestamptz not null default now(),
  diubah_pada          timestamptz not null default now(),
  constraint profiles_motoris_wajib_id_karyawan
    check (role = 'admin' or id_karyawan is not null)
);

comment on table public.profiles is 'Pengganti sheet Users + Karyawan. id = auth.users.id. Akun tidak dihapus, hanya dinonaktifkan.';
comment on column public.profiles.id_karyawan is 'Kode karyawan lama (mis. KRY001). Hanya untuk tampilan & migrasi; relasi memakai id.';

create index profiles_role_status_idx on public.profiles (role, status);

create trigger profiles_set_diubah_pada
  before update on public.profiles
  for each row execute function public.set_diubah_pada();

-- ---------- Helper role (dipakai di semua kebijakan RLS) ----------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'aktif'
  );
$$;

create or replace function public.is_pengguna_aktif()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'aktif'
  );
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_pengguna_aktif() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_pengguna_aktif() to authenticated;

-- ---------- Profil otomatis saat akun Auth dibuat server ----------
-- Hanya membaca raw_app_meta_data (hanya bisa diisi service role),
-- BUKAN raw_user_meta_data (bisa diisi user sendiri) → tidak bisa dipakai menaikkan role.
-- Akun tanpa app_metadata.role tidak mendapat profil = tidak punya akses data apa pun.
create or replace function public.buat_profil_dari_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_app_meta_data ? 'role' then
    insert into public.profiles (id, nama, email, role, id_karyawan)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_app_meta_data ->> 'nama'), ''), split_part(new.email, '@', 1)),
      new.email,
      (new.raw_app_meta_data ->> 'role')::public.peran_pengguna,
      nullif(trim(new.raw_app_meta_data ->> 'id_karyawan'), '')
    )
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.buat_profil_dari_auth();

-- ---------- Sesi aktif (satu sesi per user, berlaku 8 jam) ----------
-- Single session & time-box bawaan Supabase Auth hanya di paket berbayar,
-- jadi dicatat di tabel ini dan dicek oleh middleware Next.js.
create table public.sesi_aktif (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  session_id       uuid not null,
  dibuat_pada      timestamptz not null default now(),
  terakhir_aktif   timestamptz not null default now(),
  kedaluwarsa_pada timestamptz not null,
  user_agent       text,
  ip               inet
);

comment on table public.sesi_aktif is 'Satu baris per user. session_id = klaim session_id di JWT Supabase. Login baru menimpa baris → sesi lama ditolak middleware.';

-- ---------- Percobaan login (lockout 5x gagal / 5 menit) ----------
create table public.login_percobaan (
  id       bigint generated always as identity primary key,
  email    text not null,
  ip       inet,
  berhasil boolean not null,
  waktu    timestamptz not null default now()
);

create index login_percobaan_email_waktu_idx on public.login_percobaan (lower(email), waktu desc);

-- ---------- RLS ----------
alter table public.profiles        enable row level security;
alter table public.sesi_aktif      enable row level security;
alter table public.login_percobaan enable row level security;

-- profiles: motoris hanya baca profil sendiri; admin semua. Tidak ada DELETE.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy profiles_insert_admin on public.profiles
  for insert to authenticated
  with check ((select public.is_admin()));

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- sesi_aktif: user membaca sesinya sendiri (cek middleware); admin melihat & menghapus semua.
create policy sesi_aktif_select on public.sesi_aktif
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy sesi_aktif_delete_admin on public.sesi_aktif
  for delete to authenticated
  using ((select public.is_admin()));

-- login_percobaan: tanpa policy = hanya bisa diakses fungsi server (security definer / service role).
