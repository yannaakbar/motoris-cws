"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PATH_LOGIN } from "@/lib/auth/konstanta";

export async function keluar() {
  const supabase = await createClient();
  await supabase.rpc("akhiri_sesi");
  await supabase.auth.signOut({ scope: "local" });
  redirect(`${PATH_LOGIN}?alasan=keluar`);
}

/**
 * Tombol "Tetap aktif". Mengembalikan sisa waktu sesi (ms) menurut jam server,
 * atau null bila sesi sudah tidak valid (mis. login di perangkat lain).
 */
export async function perpanjangSesi(): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("perpanjang_sesi");
  if (error || typeof data !== "string") return null;
  return new Date(data).getTime() - Date.now();
}
