import { wajibPeran } from "@/lib/auth/sesi";
import { excelRekapHarian, keBuffer } from "@/lib/laporan/excel";
import { TIPE_XLSX, responFile, responGalat } from "@/lib/laporan/respon";
import { createClient } from "@/lib/supabase/server";
import { skemaRentang, type DataRekapHarian } from "@/lib/validasi/laporan";

export const runtime = "nodejs";

// Export Excel Rekap Harian (4.16): satu sheet per tanggal kerja. Khusus admin.
export async function GET(req: Request) {
  await wajibPeran("admin");
  const url = new URL(req.url);
  const cek = skemaRentang.safeParse({ mulai: url.searchParams.get("mulai"), selesai: url.searchParams.get("selesai") });
  if (!cek.success) return responGalat(cek.error.issues[0]?.message ?? "Rentang tanggal tidak valid");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("data_rekap_harian", { p_tgl_mulai: cek.data.mulai, p_tgl_selesai: cek.data.selesai });
  if (error) {
    if (error.code === "P0001") return responGalat(error.message);
    console.error("[laporan] rekap harian gagal", { code: error.code, message: error.message });
    return responGalat("Data rekap gagal dimuat", 500);
  }
  const isi = await keBuffer(excelRekapHarian(data as DataRekapHarian));
  const nama = cek.data.mulai === cek.data.selesai ? cek.data.mulai : `${cek.data.mulai}_${cek.data.selesai}`;
  return responFile(isi, `rekap-harian_${nama}.xlsx`, TIPE_XLSX);
}
