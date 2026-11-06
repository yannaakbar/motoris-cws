"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { skemaLogin } from "@/lib/validasi/auth";
import {
  BERANDA,
  PARAM_TUJUAN,
  PESAN_GALAT_SISTEM,
  pathTujuanAman,
  pesanTerkunci,
  type Peran,
  type HasilLoginGagal,
} from "@/lib/auth/konstanta";

export type StateLogin = {
  pesan: string | null;
  email: string;
};

export async function masuk(_sebelumnya: StateLogin, formData: FormData): Promise<StateLogin> {
  const emailMentah = String(formData.get("email") ?? "");
  const hasil = skemaLogin.safeParse({
    email: emailMentah,
    password: formData.get("password"),
  });
  if (!hasil.success) {
    return { pesan: hasil.error.issues[0]?.message ?? "Data tidak valid", email: emailMentah };
  }

  const { email, password } = hasil.data;
  const supabase = await createClient();

  // 1. Tolak sebelum mencoba password bila akun sedang dikunci.
  const { data: sisaDetik, error: galatKunci } = await supabase.rpc("cek_lockout", {
    p_email: email,
  });
  if (galatKunci) return { pesan: PESAN_GALAT_SISTEM, email };
  if (typeof sisaDetik === "number" && sisaDetik > 0) {
    return { pesan: pesanTerkunci(sisaDetik), email };
  }

  // 2. Login lewat Supabase Auth.
  const { error: galatLogin } = await supabase.auth.signInWithPassword({ email, password });

  if (galatLogin) {
    if (galatLogin.code === "user_banned") {
      return { pesan: "Akun tidak aktif. Hubungi admin.", email };
    }
    if (galatLogin.code !== "invalid_credentials") {
      return { pesan: PESAN_GALAT_SISTEM, email };
    }
    const { data } = await supabase.rpc("catat_login_gagal", { p_email: email });
    const gagal = data as HasilLoginGagal | null;
    if (gagal?.terkunci) return { pesan: pesanTerkunci(gagal.sisa_detik), email };
    return {
      pesan: gagal
        ? `Email atau password salah. Sisa percobaan: ${gagal.sisa_percobaan}`
        : "Email atau password salah.",
      email,
    };
  }

  // 3. Daftarkan sesi aplikasi (menimpa sesi di perangkat lain).
  const daftarHeader = await headers();
  const ip =
    daftarHeader.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    daftarHeader.get("x-real-ip") ??
    null;

  const { error: galatSesi } = await supabase.rpc("daftarkan_sesi", {
    p_user_agent: daftarHeader.get("user-agent"),
    p_ip: ip,
  });

  if (galatSesi) {
    await supabase.auth.signOut({ scope: "local" });
    return {
      pesan:
        galatSesi.code === "42501"
          ? "Akun tidak aktif, belum terdaftar, atau sedang dikunci. Hubungi admin."
          : PESAN_GALAT_SISTEM,
      email,
    };
  }

  // 4. Cabut refresh token sesi lama di perangkat lain.
  await supabase.auth.signOut({ scope: "others" });

  // 5. Kembali ke halaman tujuan (mis. notifikasi yang diketuk saat sesi habis) bila sesuai peran.
  //    Peran dari app_metadata (diisi server). Selain itu ke "/" → proxy mengarahkan ke beranda.
  const tujuan = pathTujuanAman(formData.get(PARAM_TUJUAN));
  if (tujuan) {
    const { data: klaim } = await supabase.auth.getClaims();
    const peran = (klaim?.claims?.app_metadata as { role?: Peran } | undefined)?.role;
    const beranda = peran ? BERANDA[peran] : null;
    if (beranda && (tujuan === beranda || tujuan.startsWith(`${beranda}/`) || tujuan.startsWith(`${beranda}?`))) {
      redirect(tujuan);
    }
  }
  redirect("/");
}
