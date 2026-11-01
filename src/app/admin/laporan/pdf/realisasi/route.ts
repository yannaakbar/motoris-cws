import { wajibPeran } from "@/lib/auth/sesi";
import { muatLaporanRealisasi } from "@/lib/laporan/data";
import { renderPdfRealisasi } from "@/lib/laporan/pdf-realisasi";
import { responFile, responGalat } from "@/lib/laporan/respon";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Laporan realisasi KPI per periode (PDF A4 landscape). Khusus admin.
export async function GET(req: Request) {
  await wajibPeran("admin");
  const supabase = await createClient();
  const lap = await muatLaporanRealisasi(supabase, new URL(req.url).searchParams.get("periode"));
  if (!lap) return responGalat("Data realisasi gagal dimuat", 500);
  if (!lap.periode) return responGalat("Belum ada periode KPI", 404);
  const pdf = await renderPdfRealisasi(lap);
  return responFile(pdf, `realisasi-kpi_${lap.periode.tahun}-${String(lap.periode.bulan).padStart(2, "0")}.pdf`, "application/pdf", true);
}
