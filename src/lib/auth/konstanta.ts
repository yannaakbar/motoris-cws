export type Peran = "admin" | "motoris";

export type AlasanSesi =
  | "ok"
  | "tidak_terdaftar"
  | "nonaktif"
  | "tidak_ada"
  | "perangkat_lain"
  | "kedaluwarsa";

// Baris hasil fungsi public.cek_sesi()
export type HasilCekSesi = {
  valid: boolean;
  alasan: AlasanSesi;
  role: Peran | null;
  nama: string | null;
  wajib_ganti_password: boolean;
  kedaluwarsa_pada: string | null;
};

export type SesiValid = HasilCekSesi & {
  valid: true;
  role: Peran;
  nama: string;
  kedaluwarsa_pada: string;
};

// Hasil fungsi public.catat_login_gagal()
export type HasilLoginGagal = {
  terkunci: boolean;
  sisa_detik: number;
  sisa_percobaan: number;
};

export const PATH_LOGIN = "/login";
export const PATH_GANTI_PASSWORD = "/ganti-password";

export const BERANDA: Record<Peran, string> = {
  admin: "/admin",
  motoris: "/motoris",
};

// Peringatan muncul 10 menit sebelum sesi berakhir (PRD 4.1).
export const PERINGATAN_SEBELUM_MS = 10 * 60 * 1000;

export const PESAN_GALAT_SISTEM = "Terjadi kesalahan sistem. Silakan coba lagi.";
// Server Action gagal di tingkat jaringan/respons (bukan galat yang dikembalikan action).
export const PESAN_GAGAL_TERHUBUNG = "Gagal terhubung ke server. Periksa koneksi lalu coba lagi; bila berulang, muat ulang halaman.";

export type InfoLogin = { pesan: string; jenis: "info" | "galat" };

// Pesan di halaman login berdasarkan ?alasan=
export const PESAN_ALASAN: Record<string, InfoLogin> = {
  keluar: { pesan: "Anda telah keluar.", jenis: "info" },
  kedaluwarsa: { pesan: "Sesi berakhir. Silakan login kembali.", jenis: "info" },
  perangkat_lain: {
    pesan: "Akun Anda baru saja login di perangkat lain, sesi di perangkat ini diakhiri.",
    jenis: "galat",
  },
  nonaktif: { pesan: "Akun tidak aktif. Hubungi admin.", jenis: "galat" },
  tidak_terdaftar: { pesan: "Akun belum terdaftar di aplikasi. Hubungi admin.", jenis: "galat" },
  tidak_ada: { pesan: "Silakan login kembali.", jenis: "info" },
  password_diubah: { pesan: "Password berhasil diubah. Silakan login kembali.", jenis: "info" },
};

export function pesanTerkunci(sisaDetik: number): string {
  const menit = Math.max(1, Math.ceil(sisaDetik / 60));
  return `Terlalu banyak percobaan. Coba lagi dalam ${menit} menit.`;
}

// Parameter ?redirect= di /login: halaman tujuan setelah login (mis. dari notifikasi yang diketuk
// saat sesi sudah habis). Hanya path internal area aplikasi; selain itu diabaikan (cegah open redirect).
export const PARAM_TUJUAN = "redirect";
const AREA_TUJUAN = ["/motoris", "/admin"] as const;

export function pathTujuanAman(nilai: unknown): string | null {
  if (typeof nilai !== "string" || nilai.length === 0 || nilai.length > 300) return null;
  if (!nilai.startsWith("/") || nilai.startsWith("//") || nilai.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(nilai, "http://lokal.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://lokal.invalid") return null;
  const cocok = AREA_TUJUAN.some((a) => url.pathname === a || url.pathname.startsWith(`${a}/`));
  return cocok ? url.pathname + url.search : null;
}
