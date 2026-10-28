-- =============================================================
-- 0014_produk_admin.sql
-- Menu admin produk rokok & Gonusa (modul 4.6, keputusan No. 2 & 3):
--   - harga wajib > 0
--   - peran KPI terkunci per kategori (gdp = rokok, kopi = gonusa)
--   - tambah_produk: produk + harga awal dalam satu transaksi
--   - koreksi_harga_produk: koreksi salah ketik satu baris riwayat, wajib alasan (audit_log)
-- =============================================================

-- ---------- harga > 0 ----------
alter table public.produk_harga
  drop constraint produk_harga_harga_check,
  add constraint produk_harga_harga_check check (harga > 0);

-- ---------- peran KPI per kategori ----------
alter table public.produk
  add constraint produk_peran_kpi_sesuai_kategori check (
    peran_kpi is null
    or (peran_kpi = 'gdp'  and kategori = 'rokok')
    or (peran_kpi = 'kopi' and kategori = 'gonusa')
  );

-- ---------- tambah produk + harga awal ----------
-- Security invoker: RLS admin tetap berlaku dan audit mencatat pelaku (auth.uid()).
-- Satu panggilan RPC = satu transaksi → bila harga gagal, produk ikut batal.
create or replace function public.tambah_produk(
  p_kategori         public.kategori_produk,
  p_kode             text,
  p_nama             text,
  p_nama_cetak       text,
  p_sub_kategori     text,
  p_satuan           text,
  p_isi_per_bal      integer,
  p_is_flat          boolean,
  p_flat_per_motoris integer,
  p_peran_kpi        public.peran_kpi_produk,
  p_urutan           integer,
  p_harga            bigint,
  p_berlaku_mulai    date
)
returns public.produk
language plpgsql
set search_path = ''
as $$
declare
  v_produk public.produk;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  insert into public.produk (
    kategori, kode, nama, nama_cetak, sub_kategori, satuan,
    isi_per_bal, is_flat, flat_per_motoris, peran_kpi, urutan
  )
  values (
    p_kategori, p_kode, p_nama, p_nama_cetak, p_sub_kategori, coalesce(p_satuan, 'bks'),
    p_isi_per_bal, coalesce(p_is_flat, false), p_flat_per_motoris, p_peran_kpi, coalesce(p_urutan, 0)
  )
  returning * into v_produk;

  insert into public.produk_harga (produk_id, harga, berlaku_mulai)
  values (v_produk.id, p_harga, coalesce(p_berlaku_mulai, public.hari_ini_jakarta()));

  return v_produk;
end;
$$;

revoke all on function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date
) from public, anon;
grant execute on function public.tambah_produk(
  public.kategori_produk, text, text, text, text, text, integer, boolean, integer,
  public.peran_kpi_produk, integer, bigint, date
) to authenticated;

-- ---------- koreksi salah ketik harga ----------
-- Hanya memperbaiki baris riwayat; harga di rekap_harian_item adalah snapshot dan tidak ikut berubah.
create or replace function public.koreksi_harga_produk(
  p_harga_id      uuid,
  p_harga         bigint,
  p_berlaku_mulai date,
  p_alasan        text
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  if length(trim(coalesce(p_alasan, ''))) < 3 then
    raise exception 'Alasan koreksi wajib diisi' using errcode = '22023';
  end if;

  perform set_config('app.alasan', trim(p_alasan), true);

  update public.produk_harga
  set harga = p_harga,
      berlaku_mulai = p_berlaku_mulai
  where id = p_harga_id;

  if not found then
    raise exception 'Riwayat harga tidak ditemukan' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.koreksi_harga_produk(uuid, bigint, date, text) from public, anon;
grant execute on function public.koreksi_harga_produk(uuid, bigint, date, text) to authenticated;
