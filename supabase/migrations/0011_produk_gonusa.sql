-- =============================================================
-- 0011_produk_gonusa.sql
-- Manajemen produk Gonusa terpisah (menu sendiri, tabel tetap `produk`):
--   - satuan bebas (bukan hanya bks/renteng)
--   - sub_kategori opsional (mis. Kopi, Minuman)
--   - kode otomatis bila tidak diisi
--   - hapus produk: hapus permanen bila belum pernah dipakai,
--     selain itu dinonaktifkan agar data lama tetap utuh (PRD 4.6)
-- =============================================================

-- ---------- satuan: enum → text ----------
drop view public.v_produk_harga_berlaku;

alter table public.produk
  alter column satuan drop default,
  alter column satuan type text using satuan::text,
  alter column satuan set default 'bks',
  add constraint produk_satuan_tidak_kosong check (length(trim(satuan)) > 0);

drop type public.satuan_produk;

comment on column public.produk.satuan is 'Satuan jual/stok, mis. bks, renteng, pcs, botol. Rokok memakai bks (isi_per_bal dalam bks).';

-- ---------- sub_kategori ----------
alter table public.produk add column sub_kategori text;
comment on column public.produk.sub_kategori is 'Pengelompokan opsional di dalam kategori, mis. Kopi atau Minuman untuk Gonusa.';

-- ---------- kode otomatis ----------
create sequence public.produk_kode_seq;

create or replace function public.produk_isi_kode()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kode is null or trim(new.kode) = '' then
    new.kode := case new.kategori when 'gonusa' then 'GNS' else 'RKK' end
                || lpad(nextval('public.produk_kode_seq')::text, 3, '0');
  else
    new.kode := upper(trim(new.kode));
  end if;
  return new;
end;
$$;

create trigger produk_isi_kode
  before insert or update of kode on public.produk
  for each row execute function public.produk_isi_kode();

-- ---------- view harga berlaku (dibuat ulang dengan kolom baru) ----------
create view public.v_produk_harga_berlaku
with (security_invoker = true) as
select
  p.*,
  public.harga_produk_pada(p.id, public.hari_ini_jakarta()) as harga_berlaku
from public.produk p;

-- ---------- hapus produk ----------
-- Riwayat harga ikut terhapus hanya bila produknya benar-benar dihapus
-- (produk yang belum pernah dipakai transaksi).
alter table public.produk_harga
  drop constraint produk_harga_produk_id_fkey,
  add constraint produk_harga_produk_id_fkey
    foreign key (produk_id) references public.produk (id) on delete cascade;

create policy produk_delete_admin on public.produk
  for delete to authenticated using ((select public.is_admin()));

-- Mengembalikan 'dihapus' atau 'dinonaktifkan'.
create or replace function public.hapus_produk(p_produk_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  begin
    delete from public.produk where id = p_produk_id;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
    end if;
    return 'dihapus';
  exception when foreign_key_violation then
    -- Sudah dipakai rekap, stok, bon, atau setting N+ → nonaktifkan saja.
    update public.produk set is_active = false where id = p_produk_id;
    return 'dinonaktifkan';
  end;
end;
$$;

revoke all on function public.hapus_produk(uuid) from public, anon;
grant execute on function public.hapus_produk(uuid) to authenticated;
