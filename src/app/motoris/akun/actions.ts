"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { BUCKET_SLIP, UMUR_SIGNED_URL } from "@/lib/slip/konstanta";
import { createClient } from "@/lib/supabase/server";
import { skemaEndpoint, skemaLangganan, type InputLangganan } from "@/lib/validasi/notifikasi";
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

// ---------- Notifikasi Web Push (Langkah 15b, keputusan No. 31) ----------

function segarkanNotifikasi() {
  revalidatePath("/motoris/akun");
  revalidatePath("/motoris");
}

/** Simpan langganan perangkat ini + nyalakan notifikasi (fungsi simpan_langganan, 0028). */
export async function simpanLanggananPush(input: InputLangganan): Promise<HasilAksi> {
  await wajibPeran("motoris");
  const cek = skemaLangganan.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const ua = (await headers()).get("user-agent")?.slice(0, 500) ?? null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("simpan_langganan", {
    p_endpoint: cek.data.endpoint,
    p_p256dh: cek.data.p256dh,
    p_auth: cek.data.auth,
    p_user_agent: ua,
  });
  if (error) return galatDb("notifikasi", "simpan langganan", error);
  segarkanNotifikasi();
  return { ok: true, pesan: "Notifikasi aktif di perangkat ini." };
}

/** Matikan notifikasi: hapus langganan perangkat ini (bila ada) + notifikasi_aktif = false. */
export async function matikanNotifikasi(endpoint: string | null): Promise<HasilAksi> {
  await wajibPeran("motoris");
  const supabase = await createClient();
  let error;
  if (endpoint) {
    const cek = skemaEndpoint.safeParse(endpoint);
    if (!cek.success) return galatZod(cek.error.issues);
    ({ error } = await supabase.rpc("hapus_langganan", { p_endpoint: cek.data }));
  } else {
    ({ error } = await supabase.rpc("atur_notifikasi", { p_aktif: false }));
  }
  if (error) return galatDb("notifikasi", "matikan notifikasi", error);
  segarkanNotifikasi();
  return { ok: true, pesan: "Notifikasi dimatikan." };
}

/** Apakah endpoint perangkat ini terdaftar atas akun yang login (RLS: hanya miliknya). */
export async function cekLanggananPush(endpoint: string): Promise<boolean> {
  await wajibPeran("motoris");
  const cek = skemaEndpoint.safeParse(endpoint);
  if (!cek.success) return false;
  const supabase = await createClient();
  const { data } = await supabase.from("push_langganan").select("id").eq("endpoint", cek.data).maybeSingle();
  return !!data;
}
