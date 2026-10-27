-- =============================================================
-- 0013_karyawan_akun.sql
-- Modul 4.5: email profil unik (tanpa beda huruf besar/kecil) dan
-- nilai bank tetap. Biaya transfer slip bergantung pada nilai persis 'BCA'.
-- =============================================================

create unique index profiles_email_unik_idx
  on public.profiles (lower(email))
  where email is not null;

alter table public.profiles
  add constraint profiles_bank_valid
  check (bank is null or bank in ('BCA', 'BRI', 'BNI', 'MANDIRI', 'BSI', 'LAINNYA'));

comment on column public.profiles.bank is 'Huruf besar: BCA, BRI, BNI, MANDIRI, BSI, LAINNYA. Selain BCA dikenai biaya transfer di slip.';
