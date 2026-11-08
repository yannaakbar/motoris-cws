"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { cekPeranAksi } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import {
  skemaIdAudit,
  skemaPaksaLogout,
  skemaPaksaLogoutSemua,
  type DetailAudit,
} from "@/lib/validasi/sesi-audit";

export type HasilAksiSesi = { ok: true; pesan: string } | { ok: false; pesan: string };
export type HasilDetailAudit = { ok: true; data: DetailAudit } | { ok: false; pesan: string };

type InfoGalat = { code?: string; message?: string };

const PATH = "/admin/sesi-audit";

function galatDb(langkah: string, error: InfoGalat): { ok: false; pesan: string } {
  // 22023 / P0002 = pesan validasi dari fungsi 0031 (aman ditampilkan).
  if (error.code === "22023" || error.code === "P0002") return { ok: false, pesan: error.message ?? PESAN_GALAT_SISTEM };
  if (error.code === "42501") return { ok: false, pesan: "Akses ditolak." };
  console.error(`[sesi-audit] ${langkah} gagal`, { code: error.code ?? "tanpa_kode", message: error.message ?? null });
  return { ok: false, pesan: PESAN_GALAT_SISTEM };
}

/** Paksa logout satu pengguna (hapus sesi aplikasi + sesi Auth). Ditulis lewat sesi admin agar audit mencatat pelaku. */
export async function paksaLogout(userId: string, alasan: string): Promise<HasilAksiSesi> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return akses;
  const cek = skemaPaksaLogout.safeParse({ user_id: userId, alasan });
  if (!cek.success) return { ok: false, pesan: cek.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("paksa_logout", { p_user_id: cek.data.user_id, p_alasan: cek.data.alasan });
  if (error) return galatDb("paksa_logout", error);
  revalidatePath(PATH);
  const nama = (data as { nama?: string } | null)?.nama ?? "Pengguna";
  return { ok: true, pesan: `${nama} dikeluarkan dari aplikasi di semua perangkat.` };
}

/** Paksa logout semua motoris (opsional: termasuk admin lain). Pemanggil tidak ikut keluar. */
export async function paksaLogoutSemua(alasan: string, termasukAdmin: boolean): Promise<HasilAksiSesi> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return akses;
  const cek = skemaPaksaLogoutSemua.safeParse({ alasan, termasuk_admin: termasukAdmin });
  if (!cek.success) return { ok: false, pesan: cek.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("paksa_logout_semua", {
    p_alasan: cek.data.alasan,
    p_termasuk_admin: cek.data.termasuk_admin,
  });
  if (error) return galatDb("paksa_logout_semua", error);
  revalidatePath(PATH);
  const jumlah = (data as { jumlah?: number } | null)?.jumlah ?? 0;
  return {
    ok: true,
    pesan: jumlah === 0 ? "Tidak ada sesi yang perlu diakhiri." : `${jumlah} pengguna dikeluarkan dari aplikasi.`,
  };
}

export async function ambilDetailAudit(id: number): Promise<HasilDetailAudit> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return akses;
  const cek = skemaIdAudit.safeParse(id);
  if (!cek.success) return { ok: false, pesan: "Catatan audit tidak ditemukan." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("detail_audit", { p_id: cek.data });
  if (error || !data) return galatDb("detail_audit", error ?? {});
  return { ok: true, data: data as DetailAudit };
}
