-- =============================================================
-- 0012_fungsi_login_sesi.sql
-- Modul 4.1: lockout 5x gagal / 5 menit, satu sesi aktif per user,
-- sesi 8 jam (bisa diperpanjang lewat tombol "Tetap aktif"),
-- wajib ganti password di login pertama.
-- =============================================================

-- Status lockout per email (perilaku sama dengan auth.gs v1.3):
-- gagal ke-5 → terkunci 5 menit lalu hitungan direset; login berhasil → direset.
create table public.login_kunci (
  email           text primary key,
  gagal           integer not null default 0 check (gagal >= 0),
  terkunci_sampai timestamptz,
  diubah_pada     timestamptz not null default now()
);

comment on table public.login_kunci is 'Diakses hanya lewat fungsi security definer di bawah. Tanpa policy RLS.';

alter table public.login_kunci enable row level security;

-- ---------- Konstanta ----------
create or replace function public.durasi_sesi()
returns interval language sql immutable set search_path = '' as $$ select interval '8 hours' $$;

-- ---------- Lockout (dipanggil sebelum login, oleh anon) ----------

-- Sisa detik terkunci; 0 = boleh mencoba login.
create or replace function public.cek_lockout(p_email text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select greatest(0, ceil(extract(epoch from (k.terkunci_sampai - now()))))::integer
    from public.login_kunci k
    where k.email = lower(trim(p_email))
  ), 0);
$$;

-- Catat login gagal. Mengembalikan {terkunci, sisa_detik, sisa_percobaan}.
create or replace function public.catat_login_gagal(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_maks  constant integer := 5;
  v_row   public.login_kunci;
begin
  if v_email is null or v_email = '' or length(v_email) > 254 then
    raise exception 'Email tidak valid' using errcode = '22023';
  end if;

  insert into public.login_percobaan (email, berhasil) values (v_email, false);

  insert into public.login_kunci (email) values (v_email)
  on conflict (email) do nothing;

  select * into v_row from public.login_kunci where email = v_email for update;

  -- Masih terkunci: tidak menambah hitungan.
  if v_row.terkunci_sampai is not null and v_row.terkunci_sampai > now() then
    return jsonb_build_object(
      'terkunci', true,
      'sisa_detik', ceil(extract(epoch from (v_row.terkunci_sampai - now())))::integer,
      'sisa_percobaan', 0
    );
  end if;

  -- Kunci lama sudah habis: mulai hitungan baru.
  if v_row.terkunci_sampai is not null then
    v_row.gagal := 0;
  end if;

  v_row.gagal := v_row.gagal + 1;

  if v_row.gagal >= v_maks then
    update public.login_kunci
      set gagal = 0, terkunci_sampai = now() + interval '5 minutes', diubah_pada = now()
      where email = v_email;
    return jsonb_build_object('terkunci', true, 'sisa_detik', 300, 'sisa_percobaan', 0);
  end if;

  update public.login_kunci
    set gagal = v_row.gagal, terkunci_sampai = null, diubah_pada = now()
    where email = v_email;

  return jsonb_build_object('terkunci', false, 'sisa_detik', 0, 'sisa_percobaan', v_maks - v_row.gagal);
end;
$$;

-- ---------- Sesi (dipanggil oleh user yang sudah login) ----------

-- Dipanggil tepat setelah signInWithPassword berhasil.
-- Menimpa sesi lama (login baru mengakhiri sesi di perangkat lain).
create or replace function public.daftarkan_sesi(p_user_agent text default null, p_ip text default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_sesi    uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_email   text := lower(trim(auth.jwt() ->> 'email'));
  v_sampai  timestamptz := now() + public.durasi_sesi();
  v_ip      inet;
begin
  if v_uid is null or v_sesi is null then
    raise exception 'Sesi tidak valid' using errcode = '28000';
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and status = 'aktif') then
    raise exception 'Akun tidak aktif atau belum terdaftar' using errcode = '42501';
  end if;

  -- Tetap hormati lockout walau login lewat API Auth langsung.
  if public.cek_lockout(v_email) > 0 then
    raise exception 'Akun sedang dikunci sementara' using errcode = '42501';
  end if;

  begin
    v_ip := nullif(trim(p_ip), '')::inet;
  exception when others then
    v_ip := null;
  end;

  insert into public.sesi_aktif (user_id, session_id, dibuat_pada, terakhir_aktif, kedaluwarsa_pada, user_agent, ip)
  values (v_uid, v_sesi, now(), now(), v_sampai, left(p_user_agent, 500), v_ip)
  on conflict (user_id) do update
    set session_id       = excluded.session_id,
        dibuat_pada      = excluded.dibuat_pada,
        terakhir_aktif   = excluded.terakhir_aktif,
        kedaluwarsa_pada = excluded.kedaluwarsa_pada,
        user_agent       = excluded.user_agent,
        ip               = excluded.ip;

  delete from public.login_kunci where email = v_email;
  insert into public.login_percobaan (email, ip, berhasil) values (v_email, v_ip, true);

  return v_sampai;
end;
$$;

-- Dipanggil proxy/middleware di setiap request halaman.
-- alasan: ok | tidak_terdaftar | nonaktif | tidak_ada | perangkat_lain | kedaluwarsa
create or replace function public.cek_sesi()
returns table (
  valid                boolean,
  alasan               text,
  role                 public.peran_pengguna,
  nama                 text,
  wajib_ganti_password boolean,
  kedaluwarsa_pada     timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_sesi uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_p    public.profiles;
  v_s    public.sesi_aktif;
begin
  select * into v_p from public.profiles where id = v_uid;
  if not found then
    return query select false, 'tidak_terdaftar'::text, null::public.peran_pengguna, null::text, false, null::timestamptz;
    return;
  end if;

  if v_p.status <> 'aktif' then
    delete from public.sesi_aktif where user_id = v_uid;
    return query select false, 'nonaktif'::text, v_p.role, v_p.nama, false, null::timestamptz;
    return;
  end if;

  select * into v_s from public.sesi_aktif where user_id = v_uid;
  if not found then
    return query select false, 'tidak_ada'::text, v_p.role, v_p.nama, false, null::timestamptz;
    return;
  end if;

  if v_sesi is null or v_s.session_id <> v_sesi then
    return query select false, 'perangkat_lain'::text, v_p.role, v_p.nama, false, null::timestamptz;
    return;
  end if;

  if v_s.kedaluwarsa_pada <= now() then
    delete from public.sesi_aktif where user_id = v_uid;
    return query select false, 'kedaluwarsa'::text, v_p.role, v_p.nama, false, v_s.kedaluwarsa_pada;
    return;
  end if;

  if v_s.terakhir_aktif < now() - interval '1 minute' then
    update public.sesi_aktif set terakhir_aktif = now() where user_id = v_uid;
  end if;

  return query select true, 'ok'::text, v_p.role, v_p.nama, v_p.wajib_ganti_password, v_s.kedaluwarsa_pada;
end;
$$;

-- Tombol "Tetap aktif": perpanjang 8 jam dari sekarang. Null bila sesi sudah tidak valid.
create or replace function public.perpanjang_sesi()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sampai timestamptz := now() + public.durasi_sesi();
begin
  update public.sesi_aktif s
    set kedaluwarsa_pada = v_sampai, terakhir_aktif = now()
    where s.user_id = auth.uid()
      and s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.kedaluwarsa_pada > now()
      and exists (select 1 from public.profiles p where p.id = s.user_id and p.status = 'aktif');
  if not found then
    return null;
  end if;
  return v_sampai;
end;
$$;

-- Logout: hapus sesi milik perangkat ini saja.
create or replace function public.akhiri_sesi()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.sesi_aktif
  where user_id = auth.uid()
    and session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid;
$$;

-- Dipanggil server setelah auth.updateUser({ password }) berhasil.
create or replace function public.selesai_ganti_password()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set wajib_ganti_password = false
  where id = auth.uid() and wajib_ganti_password;
$$;

-- ---------- Hak eksekusi ----------
revoke all on function public.durasi_sesi()                  from public;
revoke all on function public.cek_lockout(text)              from public;
revoke all on function public.catat_login_gagal(text)        from public;
revoke all on function public.daftarkan_sesi(text, text)     from public, anon;
revoke all on function public.cek_sesi()                     from public, anon;
revoke all on function public.perpanjang_sesi()              from public, anon;
revoke all on function public.akhiri_sesi()                  from public, anon;
revoke all on function public.selesai_ganti_password()       from public, anon;

grant execute on function public.durasi_sesi()               to anon, authenticated;
grant execute on function public.cek_lockout(text)           to anon, authenticated;
grant execute on function public.catat_login_gagal(text)     to anon, authenticated;
grant execute on function public.daftarkan_sesi(text, text)  to authenticated;
grant execute on function public.cek_sesi()                  to authenticated;
grant execute on function public.perpanjang_sesi()           to authenticated;
grant execute on function public.akhiri_sesi()               to authenticated;
grant execute on function public.selesai_ganti_password()    to authenticated;
