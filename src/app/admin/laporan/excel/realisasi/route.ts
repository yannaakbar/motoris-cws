import { wajibPeran } from "@/lib/auth/sesi";
import { muatLaporanRealisasi } from "@/lib/laporan/data";
import { excelRealisasi, keBuffer } from "@/lib/laporan/excel";
import { TIPE_XLSX, responFile, responGalat } from "@/lib/laporan/respon";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Laporan realisasi KPI per periode (Excel). Khusus admin.
export async function GET(req: Request) {
  await wajibPeran("admin");
  const supabase = await createClient();
  const lap = await muatLaporanRealisasi(supabase, new URL(req.url).searchParams.get("periode"));
  if (!lap) return responGalat("Data realisasi gagal dimuat", 500);
  if (!lap.periode) return responGalat("Belum ada periode KPI", 404);
  const isi = await keBuffer(excelRealisasi(lap));
  return responFile(isi, `realisasi-kpi_${lap.periode.tahun}-${String(lap.periode.bulan).padStart(2, "0")}.xlsx`, TIPE_XLSX);
}
