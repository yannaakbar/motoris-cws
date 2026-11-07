import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { hapusObjek } from "./foto";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Aturan foto R2 (4.14 & 4.15, keputusan No. 37): objek hanya dihapus bila path-nya tidak lagi dirujuk
 * outlet.foto_path maupun cek_outlet_item.foto_path mana pun (riwayat cek harus tetap punya fotonya).
 * Bila pengecekan gagal, objek TIDAK dihapus (lebih aman jadi yatim daripada riwayat kehilangan foto).
 */
export async function hapusFotoBilaTakDipakai(supabase: Supabase, path: string | null | undefined): Promise<boolean> {
  if (!path) return false;
  const { data, error } = await supabase.rpc("foto_masih_dipakai", { p_path: path });
  if (error) {
    console.error("[r2] cek foto_masih_dipakai gagal, objek tidak dihapus", { path, code: error.code, message: error.message });
    return false;
  }
  if (data === true) return false;
  return hapusObjek(path);
}
