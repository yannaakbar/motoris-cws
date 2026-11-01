"use server";

import { wajibPeran } from "@/lib/auth/sesi";
import { galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { BUCKET_SLIP, UMUR_SIGNED_URL } from "@/lib/slip/konstanta";
import { createClient } from "@/lib/supabase/server";
import { skemaIdSlip } from "@/lib/validasi/slip";

/** Signed URL 60 detik untuk PDF slip milik sendiri yang sudah dibayar (RLS slip & storage). */
export async function unduhSlipSaya(id: string): Promise<HasilAksi & { url?: string }> {
  await wajibPeran("motoris");
  const cek = skemaIdSlip.safeParse(id);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data: slip } = await supabase
    .from("slip_gaji")
    .select("pdf_path")
    .eq("id", cek.data)
    .eq("status", "dibayar")
    .is("dihapus_pada", null)
    .maybeSingle<{ pdf_path: string | null }>();
  if (!slip?.pdf_path) return { ok: false, pesan: "PDF slip belum tersedia. Hubungi admin." };
  const url = await supabase.storage.from(BUCKET_SLIP).createSignedUrl(slip.pdf_path, UMUR_SIGNED_URL, { download: true });
  if (url.error || !url.data) return { ok: false, pesan: "PDF slip belum tersedia. Hubungi admin." };
  return { ok: true, pesan: "Mengunduh slip.", url: url.data.signedUrl };
}
