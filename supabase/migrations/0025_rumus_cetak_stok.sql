-- =============================================================
-- 0025_rumus_cetak_stok.sql
-- Rumus Cetak Stok 4.7c (keputusan No. 33; mengganti aturan Stok Awal No. 32 dan PRD 4.7c):
--   - Stok Awal flat total = flat_total (tidak lagi greatest dengan bon awal + penambahan)
--   - Sisa = Σ semua mutasi, sama dengan v_stok_harian
--   - Penjualan = Stok Awal − Sisa − Sisa Pembawaan (bukan dari rekap)
--   - field baru: penjualan_rekap, selisih_penjualan, peringatan
--   - field dihapus: sisa_di_pgl, lebih_flat_total
-- =============================================================

-- ---------- Cetak stok ----------
-- Per produk yang punya bon tanggal itu atau flat total terisi:
--   flat total terisi        : bagian utama walau tanpa bon awal; Stok Awal = flat_total
--   punya bon awal & flat    : Stok Awal = qty per motoris (generate) × jumlah motoris yang punya baris bon awal
--                              (termasuk yang diubah ke 0/angka lain); penambahan tidak dihitung; ada peringatan
--   punya bon awal & non-flat: Stok Awal = Σ bon awal + Σ penambahan
--   tanpa bon awal (No. 20)  : bagian paling bawah, Stok Awal = Σ penambahan; produk flat ada peringatan
-- Sisa = Σ semua mutasi; Penjualan = Stok Awal − Sisa − Sisa Pembawaan.
-- Cetakan selalu memenuhi Stok Awal = Penjualan + Sisa + Sisa Pembawaan; Penjualan bisa negatif.
create or replace function public.data_cetak_stok(p_tanggal date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_baris jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal wajib diisi' using errcode = 'P0001';
  end if;

  with m as (
    select
      m.produk_id,
      bool_or(m.jenis in ('bon_awal', 'penambahan')) as ada_bon,
      count(distinct m.karyawan_id) filter (where m.jenis = 'bon_awal')::integer as n_bon,
      coalesce(sum(m.qty) filter (where m.jenis = 'bon_awal'), 0)::integer   as bon_awal,
      coalesce(sum(m.qty) filter (where m.jenis = 'penambahan'), 0)::integer as penambahan,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'terjual'), 0))::integer as terjual,
      (-coalesce(sum(m.qty) filter (where m.jenis = 'nplus'), 0))::integer   as nplus,
      coalesce(sum(m.qty), 0)::integer as sisa
    from public.stok_mutasi m
    where m.tanggal = p_tanggal
    group by m.produk_id
  ),
  -- Full join: produk dengan flat total terisi tetap muncul walau belum ada mutasi sama sekali.
  a as (
    select
      produk_id,
      coalesce(m.n_bon, 0) as n_bon,
      coalesce(m.bon_awal, 0) as bon_awal,
      coalesce(m.penambahan, 0) as penambahan,
      coalesce(m.terjual, 0) as terjual,
      coalesce(m.nplus, 0) as nplus,
      coalesce(m.sisa, 0) as sisa,
      coalesce(m.bon_awal, 0) + coalesce(m.penambahan, 0) as keluar,
      b.flat_total, b.qty_per_motoris as qty_harian, b.sisa_pembawaan as sisa_pembawaan_harian
    from m
    full join (select * from public.bon_stok_harian where tanggal = p_tanggal) b using (produk_id)
    where coalesce(m.ada_bon, false) or b.flat_total is not null
  ),
  s as (
    select a.*, p.kode, p.nama, coalesce(p.nama_cetak, p.nama) as label, p.kategori, p.satuan,
      p.isi_per_bal, p.urutan, p.is_flat,
      coalesce(a.qty_harian, p.flat_per_motoris, 0) as qty_per_motoris,
      coalesce(a.sisa_pembawaan_harian, 0) as sisa_pembawaan,
      case when a.flat_total is null and a.n_bon = 0 then 'tanpa_bon_awal' when p.kategori = 'rokok' then 'rokok' else 'gonusa' end as bagian,
      (a.flat_total is not null or (a.n_bon > 0 and p.is_flat)) as flat,
      case when a.flat_total is not null then a.flat_total
           when a.n_bon > 0 and p.is_flat then coalesce(a.qty_harian, p.flat_per_motoris, 0) * a.n_bon
           else a.keluar end as stok_awal
    from a
    join public.produk p on p.id = a.produk_id
  ),
  h as (
    select s.*, s.stok_awal - s.sisa - s.sisa_pembawaan as penjualan, s.terjual + s.nplus as penjualan_rekap
    from s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'produk_id', produk_id, 'kode', kode, 'nama', nama, 'label', label, 'kategori', kategori,
      'satuan', satuan, 'isi_per_bal', isi_per_bal, 'bagian', bagian, 'flat', flat,
      'jumlah_motoris', n_bon, 'qty_per_motoris', case when flat then qty_per_motoris end,
      'bon_awal', bon_awal, 'penambahan', penambahan, 'terjual', terjual, 'nplus', nplus,
      'stok_awal', stok_awal, 'penjualan', penjualan, 'sisa', sisa,
      'sisa_pembawaan', sisa_pembawaan,
      -- Tampilan bantu (tidak dicetak).
      'flat_total', flat_total,
      'keluar_ke_motoris', keluar,
      'penjualan_rekap', penjualan_rekap,
      'selisih_penjualan', penjualan - penjualan_rekap,
      'peringatan', case when is_flat and flat_total is null then 'Flat total belum diisi' end,
      'selisih_bon_awal', case when flat and flat_total is null then stok_awal - bon_awal end,
      'bawaan_pecah', case when satuan = 'bks' then public._pecah_bks(stok_awal, isi_per_bal) end,
      'sisa_pecah',   case when satuan = 'bks' then public._pecah_bks(sisa, isi_per_bal) end
    ) order by case bagian when 'rokok' then 1 when 'gonusa' then 2 else 3 end, urutan, nama), '[]'::jsonb)
  into v_baris
  from h;

  return jsonb_build_object(
    'tanggal', p_tanggal,
    'rokok',          coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'rokok'), '[]'::jsonb),
    'gonusa',         coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'gonusa'), '[]'::jsonb),
    'tanpa_bon_awal', coalesce((select jsonb_agg(e) from jsonb_array_elements(v_baris) e where e ->> 'bagian' = 'tanpa_bon_awal'), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.data_cetak_stok(date) from public, anon;
grant execute on function public.data_cetak_stok(date) to authenticated;
