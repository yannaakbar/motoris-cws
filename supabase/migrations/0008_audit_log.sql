-- =============================================================
-- 0008_audit_log.sql
-- Audit log otomatis untuk data bernilai uang (4.17, 4.4 koreksi rekap).
-- Alasan dikirim server dalam transaksi yang sama:
--   select set_config('app.alasan', 'Koreksi salah input QTY', true);
-- =============================================================

create table public.audit_log (
  id         bigint generated always as identity primary key,
  tabel      text not null,
  record_id  text,
  aksi       text not null check (aksi in ('INSERT', 'UPDATE', 'DELETE')),
  data_lama  jsonb,
  data_baru  jsonb,
  alasan     text,
  oleh       uuid references public.profiles (id),
  waktu      timestamptz not null default now()
);

create index audit_log_tabel_record_idx on public.audit_log (tabel, record_id);
create index audit_log_waktu_idx        on public.audit_log (waktu desc);
create index audit_log_oleh_idx         on public.audit_log (oleh);

create or replace function public.catat_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lama jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_baru jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row  jsonb := coalesce(v_baru, v_lama);
begin
  -- Update tanpa perubahan nilai tidak dicatat.
  if tg_op = 'UPDATE' and v_lama = v_baru then
    return null;
  end if;

  -- Rekap: hanya koreksi oleh admin (input harian motoris tidak dicatat).
  if tg_table_name in ('rekap_harian', 'rekap_harian_item') and not public.is_admin() then
    return null;
  end if;

  -- Realisasi: hanya yang menyangkut override manual (hitung ulang otomatis tidak dicatat).
  if tg_table_name = 'realisasi_kpi'
     and not coalesce((v_baru ->> 'is_override')::boolean, false)
     and not coalesce((v_lama ->> 'is_override')::boolean, false) then
    return null;
  end if;

  insert into public.audit_log (tabel, record_id, aksi, data_lama, data_baru, alasan, oleh)
  values (
    tg_table_name,
    coalesce(v_row ->> 'id', (v_row ->> 'rekap_id') || ':' || (v_row ->> 'produk_id')),
    tg_op,
    v_lama,
    v_baru,
    nullif(current_setting('app.alasan', true), ''),
    auth.uid()
  );
  return null;
end;
$$;

revoke all on function public.catat_audit() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'produk', 'produk_harga', 'target_kpi', 'realisasi_kpi',
    'aturan_insentif', 'insentif', 'parameter_gaji', 'slip_gaji', 'setting_umum',
    'rekap_harian', 'rekap_harian_item'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.catat_audit()',
      t || '_audit', t
    );
  end loop;
end;
$$;

-- ---------- RLS: hanya admin membaca; tidak ada yang bisa menulis/menghapus langsung ----------
alter table public.audit_log enable row level security;

create policy audit_log_select_admin on public.audit_log
  for select to authenticated
  using ((select public.is_admin()));
