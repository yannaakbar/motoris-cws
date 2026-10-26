-- =============================================================
-- 0010_data_awal.sql
-- Data awal = nilai v1.3. Idempotent (aman dijalankan ulang).
-- Sumber:
--   produk & harga   : code.gs resetAndReloadMasterProduk() (28 rokok + KOPI GSM + RTD)
--   produk flat      : PRD 4.6
--   aturan insentif  : Project Context (tabel insentif v1.3) / admin.gs
--   parameter gaji   : PRD 4.11 + Project Context (tabel slip v1.3)
-- Data riil dari sheet Master_Produk tetap ditimpa saat migrasi data (cocok by kode).
-- =============================================================

-- ---------- Produk ----------
insert into public.produk (kode, nama, nama_cetak, kategori, satuan, is_flat, peran_kpi, urutan)
values
  ('DSP',     'D SUPER',         'D SUPER 12',       'rokok',  'bks',     true,  'gdp',  1),
  ('LBD',     'LA BOLD',         null,               'rokok',  'bks',     false, null,   2),
  ('LPB',     'LA PURPLE B',     null,               'rokok',  'bks',     false, null,   3),
  ('LMB',     'LA MANGGO B',     null,               'rokok',  'bks',     false, null,   4),
  ('DCK',     'D COKLAT',        'D COKLAT 12',      'rokok',  'bks',     true,  null,   5),
  ('DCE',     'DC EXTRA',        null,               'rokok',  'bks',     false, null,   6),
  ('DCM',     'DC MOCCA',        null,               'rokok',  'bks',     false, null,   7),
  ('ESP',     'ESPRESSO',        null,               'rokok',  'bks',     false, null,   8),
  ('ESG',     'ESPRESSO GOLD',   null,               'rokok',  'bks',     false, null,   9),
  ('76M',     '76 MANGGA',       null,               'rokok',  'bks',     false, null,  10),
  ('76N',     '76 NANAS',        null,               'rokok',  'bks',     false, null,  11),
  ('BC',      'BROWN COFFEE',    null,               'rokok',  'bks',     false, null,  12),
  ('KT',      'KEMBANG TEBU',    'TEBU 12',          'rokok',  'bks',     true,  null,  13),
  ('SC',      'SCORPION',        'SCORPION 20',      'rokok',  'bks',     true,  null,  14),
  ('AR',      'ARMOR',           'ARMOR',            'rokok',  'bks',     true,  null,  15),
  ('APL',     '76 APEL',         '76 APEL',          'rokok',  'bks',     true,  null,  16),
  ('ELT',     'DC ELITE',        'DC ELITE 12',      'rokok',  'bks',     true,  null,  17),
  ('MK',      'MUSTANG',         null,               'rokok',  'bks',     false, null,  18),
  ('SNR',     'SENIOR',          null,               'rokok',  'bks',     false, null,  19),
  ('76R',     '76 APEL ROYAL',   '76 APEL ROYAL',    'rokok',  'bks',     true,  null,  20),
  ('MLB',     'MLD BS',          null,               'rokok',  'bks',     false, null,  21),
  ('DSK',     'DS KRETEK',       'DS KRETEK 12',     'rokok',  'bks',     true,  null,  22),
  ('76MR',    '76 MANGGA ROYAL', null,               'rokok',  'bks',     false, null,  23),
  ('ULTIMO',  'ULTIMO FILTER',   null,               'rokok',  'bks',     false, null,  24),
  ('RSC',     'RED SCORPION',    'RED SCORPION K16', 'rokok',  'bks',     true,  null,  25),
  ('D_D',     'DJARUM D',        'DJARUM D',         'rokok',  'bks',     true,  null,  26),
  ('BLACKM',  'BLACK MATCHA 12', 'BLACK MATCHA 12',  'rokok',  'bks',     true,  null,  27),
  ('TENMILD', 'TEN MILD BERRY',  'TEN MILD BERRY',   'rokok',  'bks',     true,  null,  28),
  ('KOP',     'KOPI GSM',        'KOPI GSM',         'gonusa', 'renteng', false, 'kopi', 29),
  ('RTD',     'RTD',             null,               'gonusa', 'bks',     false, null,  30)
on conflict (kode) do nothing;

-- ---------- Harga awal (Rp per satuan) ----------
insert into public.produk_harga (produk_id, harga, berlaku_mulai)
select p.id, h.harga, date '2025-01-01'
from (values
  ('DSP', 22900), ('LBD', 37400), ('LPB', 33800), ('LMB', 33800), ('DCK', 16400),
  ('DCE', 15500), ('DCM', 16300), ('ESP', 16300), ('ESG', 17700), ('76M', 14600),
  ('76N', 13700), ('BC', 15600),  ('KT', 11000),  ('SC', 28000),  ('AR', 9000),
  ('APL', 14500), ('ELT', 16400), ('MK', 11000),  ('SNR', 11700), ('76R', 15300),
  ('MLB', 21900), ('DSK', 16000), ('76MR', 14600), ('ULTIMO', 14600), ('RSC', 8000),
  ('D_D', 13500), ('BLACKM', 15300), ('TENMILD', 22000), ('KOP', 14200), ('RTD', 3000)
) as h (kode, harga)
join public.produk p on p.kode = h.kode
on conflict (produk_id, berlaku_mulai) do nothing;

-- ---------- Aturan insentif default v1.3 (periode_id null) ----------
-- Maksimal 150.000 + 100.000 + 100.000 + 150.000 = 500.000 per bulan.
insert into public.aturan_insentif (periode_id, kpi, nominal, is_penentu)
values
  (null, 'ec_p1',  150000, false),
  (null, 'ec_p2',  100000, false),
  (null, 'ec_gdp', 100000, false),
  (null, 'omset',  150000, false),
  (null, 'call',        0, true),
  (null, 'kopi',        0, true),
  (null, 'hk',          0, true)
on conflict (periode_id, kpi) do nothing;

-- ---------- Parameter gaji awal ----------
-- Rumus baru PRD 4.11: gaji pokok/bensin/makan = tarif harian × HK aktual.
insert into public.parameter_gaji (
  berlaku_mulai, gaji_pokok_harian, uang_bensin_harian, uang_makan_harian,
  tunjangan_tetap, dasar_upah_bpjs, persen_bpjs_tk, persen_bpjs_kes,
  jaminan, biaya_transfer_non_bca
)
values (date '2025-01-01', 82500, 25000, 22500, 350000, 2369380, 3.00, 1.00, 100000, 6500)
on conflict (berlaku_mulai) do nothing;

-- ---------- Setting umum ----------
-- produk_nplus_id sengaja dikosongkan sampai dikonfirmasi (temuan #8: kode lama memotong
-- "APEL", label form "N+ DS Kretek 12"). nama_pgl diisi admin di menu Setting.
insert into public.setting_umum (id, nama_pgl, produk_nplus_id, nama_pimpinan, jabatan_pimpinan)
values (1, null, null, 'Rosmelia', 'Pimpinan')
on conflict (id) do nothing;
