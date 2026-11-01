import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  BERANDA,
  PATH_GANTI_PASSWORD,
  PATH_LOGIN,
  type HasilCekSesi,
  type Peran,
  type SesiValid,
} from "@/lib/auth/konstanta";

// Satu panggilan cek_sesi per render (di-cache per request).
export const ambilSesi = cache(async (): Promise<HasilCekSesi | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cek_sesi").single<HasilCekSesi>();
  if (error || !data) return null;
  return data;
});

function sesiValid(sesi: HasilCekSesi | null): sesi is SesiValid {
  return !!sesi && sesi.valid && !!sesi.role && !!sesi.nama && !!sesi.kedaluwarsa_pada;
}

// Pemeriksaan kedua di server (selain proxy): halaman tidak boleh hanya
// mengandalkan proxy untuk hak akses.
export async function wajibLogin(): Promise<SesiValid> {
  const sesi = await ambilSesi();
  if (!sesiValid(sesi)) {
    redirect(`${PATH_LOGIN}?alasan=${sesi?.alasan ?? "tidak_ada"}`);
  }
  return sesi;
}

export async function wajibPeran(peran: Peran): Promise<SesiValid> {
  const sesi = await wajibLogin();
  if (sesi.wajib_ganti_password) redirect(PATH_GANTI_PASSWORD);
  if (sesi.role !== peran) redirect(BERANDA[sesi.role]);
  return sesi;
}

export const PESAN_SESI_HABIS = "Sesi habis, silakan login ulang.";

// Varian wajibPeran untuk Server Action: tidak redirect, mengembalikan pesan
// agar klien bisa menampilkannya sebagai toast.
export async function cekPeranAksi(
  peran: Peran,
): Promise<{ ok: true; sesi: SesiValid } | { ok: false; pesan: string }> {
  const sesi = await ambilSesi();
  if (!sesiValid(sesi)) return { ok: false, pesan: PESAN_SESI_HABIS };
  if (sesi.wajib_ganti_password) return { ok: false, pesan: "Ganti password terlebih dahulu." };
  if (sesi.role !== peran) return { ok: false, pesan: "Anda tidak punya akses untuk aksi ini." };
  return { ok: true, sesi };
}

// Sisa waktu sesi menurut jam server, dikirim ke PeringatanSesi.
export function sisaSesiMs(sesi: SesiValid): number {
  return new Date(sesi.kedaluwarsa_pada).getTime() - Date.now();
}
