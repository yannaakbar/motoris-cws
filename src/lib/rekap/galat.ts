import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";

export type HasilAksi = { ok: true; pesan: string } | { ok: false; pesan: string; produkId?: string; perluAlasan?: boolean };

type InfoGalat = { code?: string; message?: string; details?: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Galat Postgres → pesan ramah. P0001/P0002 sudah ditulis ramah di fungsi; DETAIL = produk_id bila galat per produk. */
export function galatDb(modul: string, langkah: string, error: InfoGalat): HasilAksi & { ok: false } {
  const produkId = error.details && UUID.test(error.details) ? error.details : undefined;
  if (error.code === "P0001" || error.code === "P0002") return { ok: false, pesan: error.message ?? PESAN_GALAT_SISTEM, produkId };
  if (error.code === "22023") return { ok: false, pesan: error.message ?? "Alasan wajib diisi.", perluAlasan: true };
  if (error.code === "23505") return { ok: false, pesan: "Data baru saja diubah dari tempat lain. Muat ulang lalu coba lagi." };
  if (error.code === "23514" || error.code === "22P02") return { ok: false, pesan: "Ada nilai yang tidak valid. Periksa kembali." };
  if (error.code === "42501") return { ok: false, pesan: "Akses ditolak." };
  console.error(`[${modul}] ${langkah} gagal`, { code: error.code ?? "tanpa_kode", message: error.message ?? null, details: error.details ?? null });
  return { ok: false, pesan: PESAN_GALAT_SISTEM };
}

export function galatZod(issues: { message: string }[]): HasilAksi & { ok: false } {
  return { ok: false, pesan: issues[0]?.message ?? "Data tidak valid." };
}
