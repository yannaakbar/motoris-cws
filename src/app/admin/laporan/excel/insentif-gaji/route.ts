import { wajibPeran } from "@/lib/auth/sesi";
import { muatInsentifGaji } from "@/lib/laporan/data";
import { excelInsentifGaji, keBuffer } from "@/lib/laporan/excel";
import { TIPE_XLSX, responFile, responGalat } from "@/lib/laporan/respon";
import { createClient } from "@/lib/supabase/server";
import { skemaBulanTahun } from "@/lib/validasi/laporan";

export const runtime = "nodejs";

// Rekap insentif (periode KPI bulan X) & slip gaji (bulan X) — dua sheet. Khusus admin.
export async function GET(req: Request) {
  await wajibPeran("admin");
  const url = new URL(req.url);
  const cek = skemaBulanTahun.safeParse({ bulan: url.searchParams.get("bulan"), tahun: url.searchParams.get("tahun") });
  if (!cek.success) return responGalat("Bulan/tahun tidak valid");
  const supabase = await createClient();
  const lap = await muatInsentifGaji(supabase, cek.data.bulan, cek.data.tahun);
  if (!lap) return responGalat("Data insentif & gaji gagal dimuat", 500);
  const isi = await keBuffer(excelInsentifGaji(lap));
  return responFile(isi, `insentif-gaji_${cek.data.tahun}-${String(cek.data.bulan).padStart(2, "0")}.xlsx`, TIPE_XLSX);
}
