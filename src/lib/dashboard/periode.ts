import "server-only";
import type { BarisAchievement } from "@/lib/achievement";
import type { createClient } from "@/lib/supabase/server";

export type KlienSupabase = Awaited<ReturnType<typeof createClient>>;

export type PeriodeRingkas = { id: string; bulan: number; tahun: number; tgl_mulai: string; tgl_selesai: string; hk_target: number; status: string };

const KOLOM_PERIODE = "id, bulan, tahun, tgl_mulai, tgl_selesai, hk_target, status";

/**
 * Periode aktif dan periode sebelumnya (berakhir paling akhir sebelum periode aktif dimulai;
 * tanpa periode aktif → periode terakhir yang sudah berakhir sebelum hari ini).
 */
export async function muatPeriodeAktifDanLalu(supabase: KlienSupabase, hariIni: string) {
  const { data: aktif, error } = await supabase.from("periode_kpi").select(KOLOM_PERIODE).eq("status", "aktif").maybeSingle<PeriodeRingkas>();
  if (error) throw new Error(error.message);
  const { data: lalu, error: galatLalu } = await supabase
    .from("periode_kpi")
    .select(KOLOM_PERIODE)
    .lt("tgl_selesai", aktif?.tgl_mulai ?? hariIni)
    .order("tgl_selesai", { ascending: false })
    .limit(1)
    .maybeSingle<PeriodeRingkas>();
  if (galatLalu) throw new Error(galatLalu.message);
  return { aktif, lalu };
}

/** Achievement dari fungsi server; RLS + cek peran di dalam fungsi. */
export async function muatAchievement(supabase: KlienSupabase, periodeId: string | undefined): Promise<BarisAchievement[]> {
  if (!periodeId) return [];
  const { data, error } = await supabase.rpc("achievement_periode", { p_periode_id: periodeId });
  if (error) throw new Error(error.message);
  return (data ?? []) as BarisAchievement[];
}
