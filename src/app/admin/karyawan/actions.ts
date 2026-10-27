"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { buatPasswordSementara } from "@/lib/auth/password-sementara";
import { wajibPeran } from "@/lib/auth/sesi";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaIdProfil, skemaKaryawan, type DataKaryawan, type InputKaryawan } from "@/lib/validasi/karyawan";

export type HasilAksiKaryawan =
  | { ok: true; pesan: string; passwordSementara?: string }
  | { ok: false; pesan: string; galat?: GalatField };

const PATH = "/admin/karyawan";
// Ban "selamanya" (± 100 tahun). Dicabut dengan "none".
const BAN_NONAKTIF = "876000h";

const PESAN = {
  idDipakai: "ID karyawan sudah dipakai.",
  emailDipakai: "Email sudah terdaftar.",
  tidakDitemukan: "Karyawan tidak ditemukan.",
} as const;

type ClientSesi = Awaited<ReturnType<typeof createClient>>;
type ProfilMotoris = { id: string; id_karyawan: string; nama: string; email: string | null; status: string };

function gagal(pesan: string, galat?: GalatField): HasilAksiKaryawan {
  return { ok: false, pesan, galat };
}

// Hanya kode galat yang dicatat; tidak pernah input form atau password.
function catatGalat(langkah: string, error: { code?: string; status?: number } | null) {
  console.error(`[karyawan] ${langkah} gagal`, error?.code ?? error?.status ?? "tanpa_kode");
}

function galatAuth(error: { code?: string; message?: string }): HasilAksiKaryawan {
  if (error.code === "email_exists" || error.code === "user_already_exists" || /already.*registered/i.test(error.message ?? "")) {
    return gagal(PESAN.emailDipakai, { email: PESAN.emailDipakai });
  }
  if (error.code === "email_address_invalid") {
    return gagal("Email ditolak sistem. Periksa kembali alamat email.", { email: "Email ditolak sistem" });
  }
  catatGalat("auth", error);
  return gagal(PESAN_GALAT_SISTEM);
}

function galatUnik(error: { code?: string; message?: string }): HasilAksiKaryawan | null {
  if (error.code !== "23505") return null;
  if (error.message?.includes("email")) return gagal(PESAN.emailDipakai, { email: PESAN.emailDipakai });
  return gagal(PESAN.idDipakai, { id_karyawan: PESAN.idDipakai });
}

// Cek ID & email belum dipakai profil lain (pesan ramah sebelum menyentuh Auth).
async function cekDuplikat(supabase: ClientSesi, data: DataKaryawan, kecualiId?: string): Promise<HasilAksiKaryawan | null> {
  let qId = supabase.from("profiles").select("id").eq("id_karyawan", data.id_karyawan);
  let qEmail = supabase.from("profiles").select("id").ilike("email", data.email.replace(/[\\%_]/g, "\\$&"));
  if (kecualiId) {
    qId = qId.neq("id", kecualiId);
    qEmail = qEmail.neq("id", kecualiId);
  }
  const [hasilId, hasilEmail] = await Promise.all([qId.limit(1), qEmail.limit(1)]);
  if (hasilId.error || hasilEmail.error) {
    catatGalat("cek duplikat", hasilId.error ?? hasilEmail.error);
    return gagal(PESAN_GALAT_SISTEM);
  }
  const galat: GalatField = {};
  if (hasilId.data.length) galat.id_karyawan = PESAN.idDipakai;
  if (hasilEmail.data.length) galat.email = PESAN.emailDipakai;
  if (galat.id_karyawan || galat.email) return gagal(galat.id_karyawan ?? galat.email ?? PESAN_GALAT_SISTEM, galat);
  return null;
}

// Form ini hanya mengelola akun motoris; admin dikelola lewat SQL.
async function ambilMotoris(supabase: ClientSesi, id: string): Promise<ProfilMotoris | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id, id_karyawan, nama, email, status")
    .eq("id", id)
    .eq("role", "motoris")
    .maybeSingle<ProfilMotoris>();
  return data;
}

function kolomProfil(data: DataKaryawan) {
  return {
    id_karyawan: data.id_karyawan,
    nama: data.nama,
    email: data.email,
    dso: data.dso,
    jabatan: data.jabatan,
    no_hp: data.no_hp,
    tanggal_masuk: data.tanggal_masuk,
    bank: data.bank,
    no_rek: data.no_rek,
  };
}

function validasi(input: InputKaryawan) {
  const hasil = skemaKaryawan.safeParse(input);
  if (!hasil.success) return { galat: gagal("Periksa kembali isian form.", galatPerField(hasil.error.issues)) };
  return { data: hasil.data };
}

// ---------- 1. Tambah ----------
export async function tambahKaryawan(input: InputKaryawan): Promise<HasilAksiKaryawan> {
  await wajibPeran("admin");
  const { data, galat } = validasi(input);
  if (!data) return galat;

  const supabase = await createClient();
  const duplikat = await cekDuplikat(supabase, data);
  if (duplikat) return duplikat;

  const admin = createAdminClient();
  const password = buatPasswordSementara();
  const { data: dibuat, error: errBuat } = await admin.auth.admin.createUser({
    email: data.email,
    password,
    email_confirm: true,
    app_metadata: { role: "motoris", nama: data.nama, id_karyawan: data.id_karyawan },
  });
  if (errBuat || !dibuat.user) return galatAuth(errBuat ?? {});

  // Profil dibuat trigger buat_profil_dari_auth; lengkapi lewat sesi admin (tercatat di audit).
  const { data: profil, error: errProfil } = await supabase
    .from("profiles")
    .update(kolomProfil(data))
    .eq("id", dibuat.user.id)
    .select("id")
    .maybeSingle();

  if (errProfil || !profil) {
    catatGalat("lengkapi profil", errProfil);
    // Batalkan: profil (FK on delete restrict) dulu, baru user Auth.
    await admin.from("profiles").delete().eq("id", dibuat.user.id);
    const { error: errHapus } = await admin.auth.admin.deleteUser(dibuat.user.id);
    if (errHapus) catatGalat("batalkan user Auth", errHapus);
    return (errProfil && galatUnik(errProfil)) ?? gagal(PESAN_GALAT_SISTEM);
  }

  revalidatePath(PATH);
  return { ok: true, pesan: `Karyawan ${data.nama} berhasil ditambahkan.`, passwordSementara: password };
}

// ---------- 2. Edit ----------
export async function editKaryawan(id: string, input: InputKaryawan): Promise<HasilAksiKaryawan> {
  await wajibPeran("admin");
  if (!skemaIdProfil.safeParse(id).success) return gagal(PESAN.tidakDitemukan);
  const { data, galat } = validasi(input);
  if (!data) return galat;

  const supabase = await createClient();
  const lama = await ambilMotoris(supabase, id);
  if (!lama) return gagal(PESAN.tidakDitemukan);

  const duplikat = await cekDuplikat(supabase, data, id);
  if (duplikat) return duplikat;

  const admin = createAdminClient();
  const emailBerubah = (lama.email ?? "").toLowerCase() !== data.email;
  const authBerubah = emailBerubah || lama.nama !== data.nama || lama.id_karyawan !== data.id_karyawan;

  if (authBerubah) {
    const { error } = await admin.auth.admin.updateUserById(id, {
      ...(emailBerubah ? { email: data.email, email_confirm: true } : {}),
      app_metadata: { nama: data.nama, id_karyawan: data.id_karyawan },
    });
    if (error) return galatAuth(error);
  }

  const { data: profil, error: errProfil } = await supabase
    .from("profiles")
    .update(kolomProfil(data))
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (errProfil || !profil) {
    catatGalat("ubah profil", errProfil);
    if (authBerubah) {
      const { error: errBalik } = await admin.auth.admin.updateUserById(id, {
        ...(emailBerubah && lama.email ? { email: lama.email, email_confirm: true } : {}),
        app_metadata: { nama: lama.nama, id_karyawan: lama.id_karyawan },
      });
      if (errBalik) catatGalat("kembalikan data Auth", errBalik);
    }
    return (errProfil && galatUnik(errProfil)) ?? gagal(PESAN_GALAT_SISTEM);
  }

  revalidatePath(PATH);
  return { ok: true, pesan: `Data ${data.nama} berhasil disimpan.` };
}

// ---------- 3. Nonaktifkan ----------
export async function nonaktifkanKaryawan(id: string): Promise<HasilAksiKaryawan> {
  await wajibPeran("admin");
  if (!skemaIdProfil.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const { data: klaim } = await supabase.auth.getClaims();
  if (klaim?.claims.sub === id) return gagal("Anda tidak bisa menonaktifkan akun sendiri.");

  const target = await ambilMotoris(supabase, id);
  if (!target) return gagal(PESAN.tidakDitemukan);
  if (target.status === "nonaktif") return gagal(`${target.nama} sudah nonaktif.`);

  // Status dulu: cek_sesi() langsung menolak akun nonaktif walau langkah berikutnya gagal.
  const { error: errStatus } = await supabase.from("profiles").update({ status: "nonaktif" }).eq("id", id);
  if (errStatus) {
    catatGalat("status nonaktif", errStatus);
    return gagal(PESAN_GALAT_SISTEM);
  }

  const { error: errBan } = await createAdminClient().auth.admin.updateUserById(id, { ban_duration: BAN_NONAKTIF });
  const { error: errSesi } = await supabase.from("sesi_aktif").delete().eq("user_id", id);
  revalidatePath(PATH);

  if (errBan || errSesi) {
    catatGalat("blokir login", errBan ?? errSesi);
    return gagal(`${target.nama} sudah nonaktif, tetapi pemblokiran login belum tuntas. Ulangi dengan Aktifkan lalu Nonaktifkan.`);
  }
  return { ok: true, pesan: `${target.nama} dinonaktifkan dan langsung dikeluarkan dari aplikasi.` };
}

// ---------- 4. Aktifkan kembali ----------
export async function aktifkanKaryawan(id: string): Promise<HasilAksiKaryawan> {
  await wajibPeran("admin");
  if (!skemaIdProfil.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const target = await ambilMotoris(supabase, id);
  if (!target) return gagal(PESAN.tidakDitemukan);

  const { error: errBan } = await createAdminClient().auth.admin.updateUserById(id, { ban_duration: "none" });
  if (errBan) {
    catatGalat("cabut ban", errBan);
    return gagal(PESAN_GALAT_SISTEM);
  }

  const { error: errStatus } = await supabase.from("profiles").update({ status: "aktif" }).eq("id", id);
  if (errStatus) {
    catatGalat("status aktif", errStatus);
    return gagal(PESAN_GALAT_SISTEM);
  }

  revalidatePath(PATH);
  return { ok: true, pesan: `${target.nama} aktif kembali dan bisa login.` };
}

// ---------- 5. Reset password ----------
export async function resetPasswordKaryawan(id: string): Promise<HasilAksiKaryawan> {
  await wajibPeran("admin");
  if (!skemaIdProfil.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const target = await ambilMotoris(supabase, id);
  if (!target) return gagal(PESAN.tidakDitemukan);

  const password = buatPasswordSementara();
  const { error: errPw } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (errPw) {
    catatGalat("reset password", errPw);
    return gagal(PESAN_GALAT_SISTEM);
  }

  const { error: errWajib } = await supabase.from("profiles").update({ wajib_ganti_password: true }).eq("id", id);
  const { error: errSesi } = await supabase.from("sesi_aktif").delete().eq("user_id", id);
  if (errWajib || errSesi) catatGalat("reset password: profil/sesi", errWajib ?? errSesi);

  revalidatePath(PATH);
  return {
    ok: true,
    pesan: errWajib || errSesi
      ? `Password ${target.nama} sudah diganti, tetapi sesi lama/kewajiban ganti password belum tercatat.`
      : `Password ${target.nama} direset. Sesi lamanya diakhiri.`,
    passwordSementara: password,
  };
}
