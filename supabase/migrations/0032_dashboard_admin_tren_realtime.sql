-- 0032_dashboard_admin_tren_realtime.sql (PRD 4.3 "Baru", keputusan No. 39 penutup Fase 2)
-- (1) tren_harian_periode: tambah EC P2 dan EC GDP (PRD: tren harian Call/EC/Omset).
--     Tipe hasil berubah → drop + create. Urutan kolom: tanggal, call, ec_p1, ec_p2, ec_gdp, omset.
--     EC GDP = Σ EC item produk ber-peran KPI 'gdp' (sama dengan realisasi, v_rekap_harian_total.total_ec_gdp).
-- (2) Realtime dashboard admin: selain realisasi_kpi & rekap_harian (0009), tambahkan tabel yang
--     angkanya tampil di dashboard: insentif (kartu insentif), slip_gaji (total gaji), target_kpi
--     (achievement motoris yang belum punya baris realisasi), profiles (motoris aktif, belum rekap).
--     Event postgres_changes tetap disaring RLS (motoris hanya baris miliknya). Bon stok tidak perlu:
--     hari berjalan hanya menghitung kegiatan s/d kemarin (No. 35), bon hari ini tidak mengubah angka.

drop function public.tren_harian_periode(uuid);

-- Hari kerja (Sen–Jum, keputusan No. 11) dari tgl_mulai s/d min(tgl_selesai, hari ini);
-- jumlah semua motoris, rekap terhapus tidak dihitung. Omset = QTY rokok (N+ tidak ikut).
create function public.tren_harian_periode(p_periode_id uuid)
returns table (tanggal date, call integer, ec_p1 integer, ec_p2 integer, ec_gdp integer, omset integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  return query
  select
    d.tgl,
    coalesce(sum(r.call), 0)::integer,
    coalesce(sum(r.ec_p1), 0)::integer,
    coalesce(sum(r.ec_p2), 0)::integer,
    coalesce(sum(r.total_ec_gdp), 0)::integer,
    coalesce(sum(r.total_qty_rokok), 0)::integer
  from public.periode_kpi p
  cross join lateral (
    select g::date as tgl
    from generate_series(p.tgl_mulai, least(p.tgl_selesai, public.hari_ini_jakarta()), interval '1 day') g
  ) d
  left join public.v_rekap_harian_total r on r.tanggal = d.tgl
  where p.id = p_periode_id
    and extract(isodow from d.tgl) < 6
  group by d.tgl
  order by d.tgl;
end;
$$;

revoke all on function public.tren_harian_periode(uuid) from public, anon;
grant execute on function public.tren_harian_periode(uuid) to authenticated;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['insentif', 'slip_gaji', 'target_kpi', 'profiles'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
