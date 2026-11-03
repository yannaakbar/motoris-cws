-- =============================================================
-- 0026_set_penambahan.sql
-- Tab Penambahan gaya spreadsheet (keputusan No. 34):
--   set_penambahan: nilai absolut total penambahan motoris × produk × tanggal.
-- Beberapa baris lama digabung jadi satu baris; nilai lamanya tersimpan di audit_log
-- (trigger stok_mutasi_audit: UPDATE/DELETE, keputusan No. 19). Baris baru membawa dibuat_oleh.
-- =============================================================

-- p_qty 0 = hapus semua penambahan kunci itu. Boleh untuk produk di luar bon awal (keputusan No. 20).
-- Mengembalikan posisi stok terbaru untuk ditampilkan di sel.
create or replace function public.set_penambahan(p_karyawan_id uuid, p_produk_id uuid, p_tanggal date, p_qty integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_karyawan record;
  v_produk   record;
  v_periode  text;
  v_minimal  integer;
  v_ids      uuid[];
  v_stok     record;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  perform public.cek_hari_kerja(p_tanggal);

  -- Dicek di sini juga: qty 0 tanpa baris tidak menulis apa pun sehingga trigger periode tidak jalan.
  v_periode := public.periode_ditutup_tanggal(p_tanggal);
  if v_periode is not null then
    raise exception 'Periode % sudah ditutup; data tidak bisa diubah. Buka kembali periode lewat menu Periode KPI bila perlu koreksi.', v_periode
      using errcode = 'P0001';
  end if;

  select nama, role, status into v_karyawan from public.profiles where id = p_karyawan_id;
  if not found then
    raise exception 'Karyawan tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_karyawan.role <> 'motoris' or v_karyawan.status <> 'aktif' then
    raise exception '% bukan motoris aktif', v_karyawan.nama using errcode = 'P0001';
  end if;

  select nama, is_active into v_produk from public.produk where id = p_produk_id;
  if not found then
    raise exception 'Produk tidak ditemukan' using errcode = 'P0002';
  end if;
  if not v_produk.is_active then
    raise exception 'Produk % nonaktif', v_produk.nama using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty < 0 or p_qty > 1000000 then
    raise exception '%: jumlah harus bilangan bulat 0–1.000.000', v_produk.nama using errcode = 'P0001';
  end if;

  perform public.kunci_stok(p_karyawan_id, p_produk_id, p_tanggal);

  -- Sisa = bon awal + penambahan + koreksi − terjual − N+ tidak boleh < 0.
  select greatest(v.terjual + v.nplus - v.bon_awal - v.koreksi, 0) into v_minimal
  from public.v_stok_harian v
  where v.karyawan_id = p_karyawan_id and v.produk_id = p_produk_id and v.tanggal = p_tanggal;
  if p_qty < coalesce(v_minimal, 0) then
    raise exception 'Penambahan % untuk % minimal % (sudah terjual/N+ melebihi stok)', v_produk.nama, v_karyawan.nama, v_minimal
      using errcode = 'P0001';
  end if;

  select array_agg(m.id order by m.dibuat_pada, m.id) into v_ids
  from public.stok_mutasi m
  where m.karyawan_id = p_karyawan_id and m.produk_id = p_produk_id
    and m.tanggal = p_tanggal and m.jenis = 'penambahan';

  if p_qty = 0 then
    delete from public.stok_mutasi where id = any (coalesce(v_ids, '{}'));
  elsif v_ids is null then
    insert into public.stok_mutasi (karyawan_id, produk_id, tanggal, jenis, qty)
    values (p_karyawan_id, p_produk_id, p_tanggal, 'penambahan', p_qty);
  else
    update public.stok_mutasi set qty = p_qty where id = v_ids[1] and qty <> p_qty;
    delete from public.stok_mutasi where id = any (v_ids[2:]);
  end if;

  -- Pengaman terakhir; penolakan normal sudah terjadi sebelum menulis.
  perform public.pastikan_sisa_stok(p_karyawan_id, p_produk_id, p_tanggal);

  select * into v_stok from public.v_stok_harian
  where karyawan_id = p_karyawan_id and produk_id = p_produk_id and tanggal = p_tanggal;
  return jsonb_build_object(
    'bon_awal',   coalesce(v_stok.bon_awal, 0),
    'penambahan', coalesce(v_stok.penambahan, 0),
    'sisa',       coalesce(v_stok.sisa, 0)
  );
end;
$$;

revoke all on function public.set_penambahan(uuid, uuid, date, integer) from public, anon;
grant execute on function public.set_penambahan(uuid, uuid, date, integer) to authenticated;
