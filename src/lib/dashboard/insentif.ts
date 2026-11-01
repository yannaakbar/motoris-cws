import "server-only";
import type { KlienSupabase } from "@/lib/dashboard/periode";
import type { StatusKpi } from "@/lib/validasi/realisasi";

export type RingkasInsentif = {
  id: string;
  bulan: number;
  tahun: number;
  status_kpi: StatusKpi;
  total: number;
  status_bayar: "belum" | "sudah";
  dibayar_pada: string | null;
};

/** Insentif milik motoris yang login (RLS), periode terbaru dulu. */
export async function muatRiwayatInsentif(supabase: KlienSupabase, batas = 12): Promise<RingkasInsentif[]> {
  const { data, error } = await supabase
    .from("v_insentif")
    .select("id, bulan, tahun, status_kpi, total, status_bayar, dibayar_pada")
    .order("tahun", { ascending: false })
    .order("bulan", { ascending: false })
    .limit(batas)
    .returns<RingkasInsentif[]>();
  if (error) throw new Error(error.message);
  return data;
}
