-- =============================================================
-- 0005_rekap_dan_stok.sql
-- Rekap harian penjualan (4.4) dan ledger stok / bon stok (4.7).
-- =============================================================

-- ---------- Rekap harian ----------
create table public.rekap_harian (
  id              uuid primary key default gen_random_uuid(),
  karyawan_id     uuid not null references public.profiles (id) on delete restrict,
  tanggal         date not null,
  call            integer not null default 0 check (call  >= 0),
  ec_p1           integer not null default 0 check (ec_p1 >= 0),
  ec_p2           integer not null default 0 check (ec_p2 >= 0),
  tunai_gonusa    bigint  not null default 0 check (tunai_gonusa >= 0),
  nplus           integer not null default 0 check (nplus >= 0),
  nplus_produk_id uuid references public.produk (id) on delete restrict,
  transfer        bigint  not null default 0 check (transfer >= 0),
  biaya           bigint  not null default 0 check (biaya    >= 0),
  dibuat_oleh     uuid references public.profiles (id) default auth.uid(),
  diubah_oleh     uuid references public.profiles (id),
  dibuat_pada     timestamptz not null default now(),
  diubah_pada     timestamptz not null default now(),
  constraint rekap_harian_karyawan_tanggal_unik unique (karyawan_id, tanggal),
  constraint rekap_harian_nplus_butuh_produk check (nplus = 0 or nplus_produk_id is not null)
);

comment on column public.rekap_harian.tunai_gonusa    is 'Setoran tunai Gonusa (Rp) = nominal penjualan kopi di cetak setoran.';
comment on column public.rekap_harian.nplus_produk_id is 'Snapshot produk yang stoknya dipotong N+ saat rekap disimpan (dari setting_umum).';
comment on column public.rekap_harian.transfer        is 'Transfer (Rp) motoris hari itu, masuk Total Transfer cetak setoran rokok.';
comment on column public.rekap_harian.biaya           is 'Biaya (Rp) motoris hari itu, masuk Total Biaya cetak setoran rokok.';

create index rekap_harian_tanggal_idx on public.rekap_harian (tanggal);

create trigger rekap_harian_set_diubah_pada
  before update on public.rekap_harian
  for each row execute function public.set_diubah_pada();

-- ---------- Item rekap (satu baris per produk) ----------
create table public.rekap_harian_item (
  rekap_id  uuid not null references public.rekap_harian (id) on delete cascade,
  produk_id uuid not null references public.produk (id) on delete restrict,
  ec        integer not null default 0 check (ec  >= 0),
  qty       integer not null default 0 check (qty >= 0),
  harga     bigint  not null check (harga >= 0),
  primary key (rekap_id, produk_id)
);

comment on column public.rekap_harian_item.harga is 'Snapshot harga per satuan pada tanggal rekap; nominal = qty × harga.';

create index rekap_harian_item_produk_idx on public.rekap_harian_item (produk_id);

-- Harga diisi otomatis dari riwayat harga sesuai tanggal rekap bila tidak dikirim.
create or replace function public.rekap_item_isi_harga()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tanggal date;
begin
  if new.harga is null then
    select tanggal into v_tanggal from public.rekap_harian where id = new.rekap_id;
    new.harga := public.harga_produk_pada(new.produk_id, v_tanggal);
    if new.harga is null then
      raise exception 'Harga produk % belum ada untuk tanggal %', new.produk_id, v_tanggal
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger rekap_harian_item_isi_harga
  before insert on public.rekap_harian_item
  for each row execute function public.rekap_item_isi_harga();

-- Total per rekap: QTY & nominal rokok, QTY kopi, EC GDP.
create view public.v_rekap_harian_total
with (security_invoker = true) as
select
  r.*,
  coalesce(sum(i.qty)           filter (where p.kategori = 'rokok'), 0)::integer as total_qty_rokok,
  coalesce(sum(i.qty * i.harga) filter (where p.kategori = 'rokok'), 0)::bigint  as total_nominal_rokok,
  coalesce(sum(i.qty)           filter (where p.peran_kpi = 'kopi'), 0)::integer as total_qty_kopi,
  coalesce(sum(i.ec)            filter (where p.peran_kpi = 'gdp'),  0)::integer as total_ec_gdp
from public.rekap_harian r
left join public.rekap_harian_item i on i.rekap_id = r.id
left join public.produk p on p.id = i.produk_id
group by r.id;

-- ---------- Ledger mutasi stok ----------
-- qty bertanda: bon_awal & penambahan positif, terjual & nplus negatif, koreksi bebas.
-- Sisa per hari = Σ qty untuk (karyawan, produk, tanggal); sisa kemarin tidak terbawa.
create table public.stok_mutasi (
  id          uuid primary key default gen_random_uuid(),
  karyawan_id uuid not null references public.profiles (id) on delete restrict,
  produk_id   uuid not null references public.produk (id) on delete restrict,
  tanggal     date not null,
  jenis       public.jenis_mutasi_stok not null,
  qty         integer not null,
  ref_id      uuid,
  keterangan  text,
  dibuat_oleh uuid references public.profiles (id) default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  constraint stok_mutasi_tanda_qty check (
       (jenis in ('bon_awal', 'penambahan') and qty >= 0)
    or (jenis in ('terjual', 'nplus')       and qty <= 0)
    or  jenis = 'koreksi'
  )
);

comment on column public.stok_mutasi.ref_id is 'Untuk terjual/nplus: id rekap_harian sumbernya.';

-- Bon awal hanya satu baris per karyawan per produk per hari (bisa diedit per karyawan).
create unique index stok_mutasi_bon_awal_unik
  on public.stok_mutasi (karyawan_id, produk_id, tanggal) where jenis = 'bon_awal';

create index stok_mutasi_karyawan_tanggal_idx on public.stok_mutasi (karyawan_id, tanggal);
create index stok_mutasi_tanggal_produk_idx   on public.stok_mutasi (tanggal, produk_id);
create index stok_mutasi_ref_idx              on public.stok_mutasi (ref_id) where ref_id is not null;

-- Data global bon per tanggal & produk: jumlah per orang saat generate dan Sisa Pembawaan.
create table public.bon_stok_harian (
  tanggal          date not null,
  produk_id        uuid not null references public.produk (id) on delete restrict,
  qty_per_motoris  integer not null default 0 check (qty_per_motoris >= 0),
  sisa_pembawaan   integer not null default 0 check (sisa_pembawaan >= 0),
  dibuat_oleh      uuid references public.profiles (id) default auth.uid(),
  dibuat_pada      timestamptz not null default now(),
  diubah_pada      timestamptz not null default now(),
  primary key (tanggal, produk_id)
);

comment on column public.bon_stok_harian.sisa_pembawaan is 'Kelebihan stok flat yang dikembalikan ke gudang (input manual admin).';

create trigger bon_stok_harian_set_diubah_pada
  before update on public.bon_stok_harian
  for each row execute function public.set_diubah_pada();

-- Posisi stok per karyawan × produk × tanggal.
create view public.v_stok_harian
with (security_invoker = true) as
select
  m.karyawan_id,
  m.produk_id,
  m.tanggal,
  coalesce(sum(m.qty) filter (where m.jenis = 'bon_awal'),   0)::integer as bon_awal,
  coalesce(sum(m.qty) filter (where m.jenis = 'penambahan'), 0)::integer as penambahan,
  (-coalesce(sum(m.qty) filter (where m.jenis in ('terjual', 'nplus')), 0))::integer as terjual,
  coalesce(sum(m.qty) filter (where m.jenis = 'koreksi'),    0)::integer as koreksi,
  coalesce(sum(m.qty), 0)::integer as sisa
from public.stok_mutasi m
group by m.karyawan_id, m.produk_id, m.tanggal;

-- ---------- RLS ----------
-- Motoris hanya MEMBACA data miliknya. Penyimpanan rekap motoris lewat fungsi server
-- (security definer) yang memvalidasi stok, menulis mutasi, dan menghitung ulang realisasi
-- dalam satu transaksi — dibuat di langkah modul 4.4.
alter table public.rekap_harian      enable row level security;
alter table public.rekap_harian_item enable row level security;
alter table public.stok_mutasi       enable row level security;
alter table public.bon_stok_harian   enable row level security;

create policy rekap_harian_select on public.rekap_harian
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and (select public.is_pengguna_aktif()))
  );

create policy rekap_harian_write_admin on public.rekap_harian
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy rekap_harian_item_select on public.rekap_harian_item
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.rekap_harian r
      where r.id = rekap_id
        and r.karyawan_id = (select auth.uid())
        and (select public.is_pengguna_aktif())
    )
  );

create policy rekap_harian_item_write_admin on public.rekap_harian_item
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy stok_mutasi_select on public.stok_mutasi
  for select to authenticated
  using (
    (select public.is_admin())
    or (karyawan_id = (select auth.uid()) and (select public.is_pengguna_aktif()))
  );

create policy stok_mutasi_write_admin on public.stok_mutasi
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy bon_stok_harian_admin on public.bon_stok_harian
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
