"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { buatPasswordSementara } from "@/lib/auth/password-sementara";
import { cekPeranAksi } from "@/lib/auth/sesi";
import { kirimNotifikasiUji } from "@/lib/notifikasi/uji";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaIdProfil, skemaKaryawan, type DataKaryawan, type InputKaryawan } from "@/lib/validasi/karyawan";

// info = berhasil dengan catatan (ditampilkan sebagai toast info, bukan sukses).
export type HasilAksiKaryawan =
  | { ok: true; pesan: string; passwordSementara?: string; info?: boolean }
  | { ok: false; pesan: string; galat?: GalatField };

const PATH = "/admin/karyawan";
// Ban "selamanya" (± 100 tahun). Dicabut dengan "none".
const BAN_NONAKTIF = "876000h";

const PESAN = {
  idDipakai: "ID karyawan sudah dipakai.",
  emailDipakai: "Email sudah terdaftar.",
  idAtauEmailDipakai: "ID karyawan atau email sudah dipakai.",
  tidakDitemukan: "Karyawan tidak ditemukan.",
  profilTidakAda: "Profil karyawan tidak ditemukan. Muat ulang halaman; bila tetap terjadi, hubungi pengelola sistem.",
  authTidakAda: "Akun login karyawan ini sudah tidak ada di sistem Auth. Hubungi pengelola sistem.",
} as const;

type ClientSesi = Awaited<ReturnType<typeof createClient>>;
type ProfilMotoris = { id: string; id_karyawan: string; nama: string; email: string | null; status: string };

function gagal(pesan: string, galat?: GalatField): HasilAksiKaryawan {
  return { ok: false, pesan, galat };
}

type InfoGalat = { code?: string; status?: number; message?: string; details?: string | null };

// Hanya kode, pesan, dan detail galat yang dicatat; tidak pernah password, key, atau isi form lengkap.
function catatGalat(langkah: string, error: InfoGalat | null) {
  console.error(`[karyawan] ${langkah} gagal`, {
    code: error?.code ?? error?.status ?? "tanpa_kode",
    message: error?.message ?? null,
    details: error?.details ?? null,
  });
}

// User Auth sudah dihapus (mis. lewat dashboard Supabase) sementara profil masih ada.
function authTidakAda(error: { code?: string; status?: number } | null): boolean {
  return error?.code === "user_not_found" || error?.status === 404;
}

function galatAuth(error: { code?: string; status?: number; message?: string }): HasilAksiKaryawan {
  if (authTidakAda(error)) {
    catatGalat("auth", error);
    return gagal(PESAN.authTidakAda);
  }
  if (error.code === "email_exists" || error.code === "user_already_exists" || /already.*registered/i.test(error.message ?? "")) {
    return gagal(PESAN.emailDipakai, { email: PESAN.emailDipakai });
  }
  if (error.code === "email_address_invalid") {
    return gagal("Email ditolak sistem. Periksa kembali alamat email.", { email: "Email ditolak sistem" });
  }
  catatGalat("auth", error);
  return gagal(PESAN_GALAT_SISTEM);
}

// 23505 = unique violation (profiles_id_karyawan_key / profiles_email_unik_idx).
function galatUnik(error: InfoGalat): HasilAksiKaryawan | null {
  if (error.code !== "23505") return null;
  const teks = `${error.message ?? ""} ${error.details ?? ""}`;
  if (teks.includes("email")) return gagal(PESAN.idAtauEmailDipakai, { email: PESAN.emailDipakai });
  if (teks.includes("id_karyawan")) return gagal(PESAN.idAtauEmailDipakai, { id_karyawan: PESAN.idDipakai });
  return gagal(PESAN.idAtauEmailDipakai);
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
  const { data, error } = await supabase
    .from("profiles")
    .select("id, id_karyawan, nama, email, status")
    .eq("id", id)
    .eq("role", "motoris")
    .maybeSingle<ProfilMotoris>();
  if (error) catatGalat("ambil profil", error);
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
async function tambah(input: InputKaryawan): Promise<HasilAksiKaryawan> {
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

  // Profil dibuat DI SINI, tidak mengandalkan trigger on_auth_user_created.
  // auth.admin.createUser menyisipkan baris auth.users dulu lalu mengisi
  // raw_app_meta_data.role lewat UPDATE terpisah, sedangkan trigger hanya
  // AFTER INSERT dan mensyaratkan role → profil tidak pernah dibuat trigger.
  // Upsert (onConflict id) tetap benar bila suatu saat trigger ikut membuat profil.
  // Pakai sesi admin (bukan service role) agar audit log mencatat pelakunya.
  const { data: profil, error: errProfil } = await supabase
    .from("profiles")
    .upsert(
      {
        id: dibuat.user.id,
        ...kolomProfil(data),
        email: data.email.toLowerCase(),
        role: "motoris",
        status: "aktif",
        wajib_ganti_password: true,
      },
      { onConflict: "id" },
    )
    .select("id")
    .single();

  if (errProfil || !profil) {
    catatGalat("buat profil", errProfil);
    // Batalkan: profil (FK on delete restrict) dulu bila sempat ada, baru user Auth.
    const { error: errHapusProfil } = await admin.from("profiles").delete().eq("id", dibuat.user.id);
    if (errHapusProfil) catatGalat("batalkan profil", errHapusProfil);
    const { error: errHapus } = await admin.auth.admin.deleteUser(dibuat.user.id);
    if (errHapus) catatGalat("batalkan user Auth", errHapus);
    return (errProfil && galatUnik(errProfil)) ?? gagal("Karyawan gagal ditambahkan. Silakan coba lagi.");
  }

  revalidatePath(PATH);
  return { ok: true, pesan: `Karyawan ${data.nama} berhasil ditambahkan.`, passwordSementara: password };
}

// ---------- 2. Edit ----------
async function edit(id: string, input: InputKaryawan): Promise<HasilAksiKaryawan> {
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
    catatGalat("ubah profil", errProfil ?? { code: "profil_tidak_ditemukan" });
    if (authBerubah) {
      const { error: errBalik } = await admin.auth.admin.updateUserById(id, {
        ...(emailBerubah && lama.email ? { email: lama.email, email_confirm: true } : {}),
        app_metadata: { nama: lama.nama, id_karyawan: lama.id_karyawan },
      });
      if (errBalik) catatGalat("kembalikan data Auth", errBalik);
    }
    // 0 baris ter-update tanpa error = profil hilang / tak terlihat RLS; jangan dianggap sukses.
    if (!errProfil) return gagal(PESAN.profilTidakAda);
    return galatUnik(errProfil) ?? gagal(PESAN_GALAT_SISTEM);
  }

  revalidatePath(PATH);
  return { ok: true, pesan: `Data ${data.nama} berhasil disimpan.` };
}

// ---------- 3. Nonaktifkan ----------
async function nonaktifkan(id: string): Promise<HasilAksiKaryawan> {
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

  // Sesi dihapus sebelum ban agar tetap terjadi walau Auth admin API gagal/melempar.
  // paksa_logout_karyawan (0031) menghapus sesi_aktif + auth.sessions (refresh token mati) dan mencatat audit.
  const { error: errSesi } = await supabase.rpc("paksa_logout_karyawan", { p_user_id: id, p_jenis: "nonaktif" });
  let errBan: InfoGalat | null = null;
  try {
    ({ error: errBan } = await createAdminClient().auth.admin.updateUserById(id, { ban_duration: BAN_NONAKTIF }));
  } catch (e) {
    errBan = { code: "auth_admin_melempar", message: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath(PATH);

  if (errSesi) {
    catatGalat("hapus sesi aktif", errSesi);
    return gagal(`${target.nama} sudah nonaktif, tetapi sesi aktifnya belum terhapus. Ulangi dengan Aktifkan lalu Nonaktifkan.`);
  }
  if (errBan && authTidakAda(errBan)) {
    // Tidak ada akun Auth = tidak ada yang bisa login; cukup status nonaktif di profil.
    return { ok: true, info: true, pesan: `${target.nama} dinonaktifkan. Akun login-nya sudah tidak ada di sistem Auth, jadi tidak perlu diblokir.` };
  }
  if (errBan) {
    catatGalat("blokir login", errBan);
    return gagal(`${target.nama} sudah nonaktif dan sesinya diakhiri, tetapi pemblokiran login di Auth gagal. Ulangi dengan Aktifkan lalu Nonaktifkan.`);
  }
  return { ok: true, pesan: `${target.nama} dinonaktifkan dan langsung dikeluarkan dari aplikasi.` };
}

// ---------- 4. Aktifkan kembali ----------
async function aktifkan(id: string): Promise<HasilAksiKaryawan> {
  if (!skemaIdProfil.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const target = await ambilMotoris(supabase, id);
  if (!target) return gagal(PESAN.tidakDitemukan);

  const { error: errBan } = await createAdminClient().auth.admin.updateUserById(id, { ban_duration: "none" });
  if (errBan) return galatAuth(errBan);

  const { error: errStatus } = await supabase.from("profiles").update({ status: "aktif" }).eq("id", id);
  if (errStatus) {
    catatGalat("status aktif", errStatus);
    return gagal(PESAN_GALAT_SISTEM);
  }

  revalidatePath(PATH);
  return { ok: true, pesan: `${target.nama} aktif kembali dan bisa login.` };
}

// ---------- 5. Reset password ----------
async function resetPassword(id: string): Promise<HasilAksiKaryawan> {
  if (!skemaIdProfil.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const target = await ambilMotoris(supabase, id);
  if (!target) return gagal(PESAN.tidakDitemukan);

  const password = buatPasswordSementara();
  const { error: errPw } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (errPw) return galatAuth(errPw);

  const { error: errWajib } = await supabase.from("profiles").update({ wajib_ganti_password: true }).eq("id", id);
  // Sesi lama diakhiri di semua perangkat (refresh token ikut dicabut), tercatat di audit.
  const { error: errSesi } = await supabase.rpc("paksa_logout_karyawan", { p_user_id: id, p_jenis: "reset_password" });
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

// ---------- Pintu masuk Server Action ----------
// Semua galat (termasuk yang dilempar SDK/jaringan) dikembalikan sebagai
// { ok:false, pesan } agar klien menampilkan toast, bukan crash.
async function aksiAdmin(langkah: string, jalankan: () => Promise<HasilAksiKaryawan>): Promise<HasilAksiKaryawan> {
  try {
    const akses = await cekPeranAksi("admin");
    if (!akses.ok) return gagal(akses.pesan);
    return await jalankan();
  } catch (e) {
    unstable_rethrow(e);
    catatGalat(langkah, { code: "dilempar", message: e instanceof Error ? e.message : String(e) });
    return gagal(PESAN_GALAT_SISTEM);
  }
}

export async function tambahKaryawan(input: InputKaryawan): Promise<HasilAksiKaryawan> {
  return aksiAdmin("tambah karyawan", () => tambah(input));
}

export async function editKaryawan(id: string, input: InputKaryawan): Promise<HasilAksiKaryawan> {
  return aksiAdmin("edit karyawan", () => edit(id, input));
}

export async function nonaktifkanKaryawan(id: string): Promise<HasilAksiKaryawan> {
  return aksiAdmin("nonaktifkan karyawan", () => nonaktifkan(id));
}

export async function aktifkanKaryawan(id: string): Promise<HasilAksiKaryawan> {
  return aksiAdmin("aktifkan karyawan", () => aktifkan(id));
}

export async function resetPasswordKaryawan(id: string): Promise<HasilAksiKaryawan> {
  return aksiAdmin("reset password", () => resetPassword(id));
}

// Notifikasi uji (Langkah 15b): pengirim yang sama dengan jadwal, tidak dicatat di notifikasi_terkirim.
export async function kirimNotifikasiUjiKaryawan(id: string): Promise<HasilAksiKaryawan> {
  return aksiAdmin("kirim notifikasi uji", async () => {
    const idValid = skemaIdProfil.safeParse(id);
    if (!idValid.success) return gagal(PESAN.tidakDitemukan);
    return kirimNotifikasiUji(idValid.data);
  });
}
