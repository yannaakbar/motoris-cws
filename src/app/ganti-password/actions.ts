"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, skemaGantiPassword, type GalatField } from "@/lib/validasi/auth";
import {
  BERANDA,
  PATH_LOGIN,
  PESAN_GALAT_SISTEM,
  type HasilCekSesi,
} from "@/lib/auth/konstanta";

export type StateGantiPassword = {
  pesan: string | null;
  galat: GalatField;
};

export async function gantiPassword(
  _sebelumnya: StateGantiPassword,
  formData: FormData,
): Promise<StateGantiPassword> {
  const supabase = await createClient();

  const { data: sesi } = await supabase.rpc("cek_sesi").single<HasilCekSesi>();
  if (!sesi?.valid || !sesi.role) {
    redirect(`${PATH_LOGIN}?alasan=${sesi?.alasan ?? "tidak_ada"}`);
  }

  const passwordLama = formData.get("password_lama");
  const hasil = skemaGantiPassword.safeParse({
    password_lama: typeof passwordLama === "string" && passwordLama !== "" ? passwordLama : undefined,
    password_baru: formData.get("password_baru"),
    konfirmasi: formData.get("konfirmasi"),
  });
  if (!hasil.success) {
    return { pesan: null, galat: galatPerField(hasil.error.issues) };
  }

  const { password_lama, password_baru } = hasil.data;

  // Ganti password sukarela wajib memasukkan password lama.
  // Login pertama (wajib_ganti_password) tidak, karena baru saja login.
  if (!sesi.wajib_ganti_password) {
    if (!password_lama) {
      return { pesan: null, galat: { password_lama: "Password lama wajib diisi" } };
    }

    const { data: dataUser } = await supabase.auth.getUser();
    const email = dataUser.user?.email;
    if (!email) redirect(`${PATH_LOGIN}?alasan=tidak_ada`);

    // Verifikasi password lama dengan client sementara (tidak menyimpan cookie),
    // lalu cabut sesi sementara itu saja.
    const verifikator = createSupabaseClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
    );
    const { error: galatVerifikasi } = await verifikator.auth.signInWithPassword({
      email,
      password: password_lama,
    });
    if (galatVerifikasi) {
      return { pesan: null, galat: { password_lama: "Password lama salah" } };
    }
    await verifikator.auth.signOut({ scope: "local" });
  }

  const { error: galatUbah } = await supabase.auth.updateUser({ password: password_baru });
  if (galatUbah) {
    if (galatUbah.code === "same_password") {
      return { pesan: null, galat: { password_baru: "Password baru tidak boleh sama dengan password lama" } };
    }
    if (galatUbah.code === "weak_password") {
      return { pesan: null, galat: { password_baru: "Password terlalu lemah. Gunakan kombinasi huruf dan angka yang lebih panjang." } };
    }
    return { pesan: PESAN_GALAT_SISTEM, galat: {} };
  }

  const { error: galatFlag } = await supabase.rpc("selesai_ganti_password");
  if (galatFlag) return { pesan: PESAN_GALAT_SISTEM, galat: {} };

  redirect(BERANDA[sesi.role]);
}
