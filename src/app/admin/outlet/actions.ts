"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { cekPeranAksi } from "@/lib/auth/sesi";
import { buatUrlLihat, buatUrlUnggah } from "@/lib/r2/foto";
import { hapusFotoBilaTakDipakai } from "@/lib/r2/hapus-aman";
import { r2Siap } from "@/lib/r2/klien";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  BATAS_UKURAN_FOTO,
  payloadOutlet,
  polaKeyFoto,
  skemaAlasanNonaktif,
  skemaIdOutlet,
  skemaOutlet,
  type InputOutlet,
} from "@/lib/validasi/outlet";

export type HasilAksiOutlet =
  | { ok: true; pesan: string; id?: string }
  | { ok: false; pesan: string; galat?: GalatField };

type InfoGalat = { code?: string; message?: string; details?: string | null };

const PESAN_R2_BELUM = "Penyimpanan foto (Cloudflare R2) belum diatur. Hubungi pengelola aplikasi.";

function gagal(pesan: string, galat?: GalatField): HasilAksiOutlet {
  return { ok: false, pesan, galat };
}

function galatDb(langkah: string, error: InfoGalat): HasilAksiOutlet {
  const pesan = error.message ?? "";
  if (error.code === "P0001" || error.code === "P0002") {
    if (pesan.includes("Kode outlet")) return gagal(pesan, { kode_outlet: pesan });
    if (pesan.includes("Latitude") || pesan.includes("luar wilayah") || pesan.includes("Koordinat")) return gagal(pesan, { lat: pesan });
    if (pesan.includes("Nama outlet")) return gagal(pesan, { nama_outlet: pesan });
    if (pesan.includes("Alasan")) return gagal(pesan, { alasan: pesan });
    return gagal(pesan);
  }
  if (error.code === "23505") return gagal(pesan || "Kode outlet sudah dipakai.", { kode_outlet: pesan || "Kode outlet sudah dipakai" });
  if (error.code === "42501") return gagal("Akses ditolak.");
  console.error(`[outlet] ${langkah} gagal`, { code: error.code ?? "tanpa_kode", message: error.message ?? null });
  return gagal(PESAN_GALAT_SISTEM);
}

function segarkan(id?: string) {
  revalidatePath("/admin/outlet");
  if (id) revalidatePath(`/admin/outlet/${id}`);
}

/** Tambah (id null) atau edit outlet. Status & foto tidak diubah di sini. */
export async function simpanOutlet(id: string | null, input: InputOutlet): Promise<HasilAksiOutlet> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return gagal(akses.pesan);
  if (id !== null && !skemaIdOutlet.safeParse(id).success) return gagal("Outlet tidak ditemukan.");
  const cek = skemaOutlet.safeParse(input);
  if (!cek.success) return gagal("Periksa kembali isian form.", galatPerField(cek.error.issues));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("simpan_outlet", { p_id: id, p_data: payloadOutlet(cek.data) });
  if (error) return galatDb("simpan", error);
  const idBaru = data as string;
  segarkan(idBaru);
  return { ok: true, pesan: id ? "Data outlet disimpan." : "Outlet baru ditambahkan.", id: idBaru };
}

export async function nonaktifkanOutlet(id: string, alasan: string): Promise<HasilAksiOutlet> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return gagal(akses.pesan);
  if (!skemaIdOutlet.safeParse(id).success) return gagal("Outlet tidak ditemukan.");
  const cek = skemaAlasanNonaktif.safeParse(alasan);
  if (!cek.success) return gagal(cek.error.issues[0].message, { alasan: cek.error.issues[0].message });

  const supabase = await createClient();
  const { error } = await supabase.rpc("nonaktifkan_outlet", { p_id: id, p_alasan: cek.data });
  if (error) return galatDb("nonaktifkan", error);
  segarkan(id);
  return { ok: true, pesan: "Outlet dinonaktifkan." };
}

export async function aktifkanOutlet(id: string): Promise<HasilAksiOutlet> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return gagal(akses.pesan);
  if (!skemaIdOutlet.safeParse(id).success) return gagal("Outlet tidak ditemukan.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("aktifkan_outlet", { p_id: id });
  if (error) return galatDb("aktifkan", error);
  segarkan(id);
  return { ok: true, pesan: "Outlet diaktifkan kembali." };
}

// ---------- Foto (Cloudflare R2) ----------
export type HasilUrlUnggah = { ok: true; key: string; url: string } | { ok: false; pesan: string };

/** Langkah 1: presigned PUT 5 menit untuk outlet/<id>/<uuid>.jpg (image/jpeg, ≤ 1 MB). */
export async function mintaUrlUnggahFoto(outletId: string, ukuran: number): Promise<HasilUrlUnggah> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return { ok: false, pesan: akses.pesan };
  if (!skemaIdOutlet.safeParse(outletId).success) return { ok: false, pesan: "Outlet tidak ditemukan." };
  if (!Number.isInteger(ukuran) || ukuran <= 0) return { ok: false, pesan: "File foto kosong." };
  if (ukuran > BATAS_UKURAN_FOTO) return { ok: false, pesan: "Foto lebih dari 1 MB setelah dikompres. Coba foto ulang." };
  if (!r2Siap()) return { ok: false, pesan: PESAN_R2_BELUM };

  const supabase = await createClient();
  const { data: outlet, error } = await supabase.from("outlet").select("id").eq("id", outletId).maybeSingle();
  if (error) {
    console.error("[outlet] cek outlet untuk foto gagal", { code: error.code, message: error.message });
    return { ok: false, pesan: PESAN_GALAT_SISTEM };
  }
  if (!outlet) return { ok: false, pesan: "Outlet tidak ditemukan." };

  const key = `outlet/${outletId}/${randomUUID()}.jpg`;
  try {
    const url = await buatUrlUnggah(key, ukuran);
    if (!url) return { ok: false, pesan: PESAN_R2_BELUM };
    return { ok: true, key, url };
  } catch (e) {
    console.error("[outlet] presign unggah gagal", { pesan: (e as Error).message });
    return { ok: false, pesan: PESAN_GALAT_SISTEM };
  }
}

export type HasilSimpanFoto = { ok: true; pesan: string; urlLihat: string | null } | { ok: false; pesan: string };

/**
 * Langkah 2 (setelah PUT ke R2 sukses): catat foto di database, lalu hapus foto lama dari R2 —
 * hanya bila tidak lagi dirujuk outlet maupun riwayat cek outlet (aturan foto R2, keputusan No. 37).
 * Bila pencatatan gagal, objek yang baru diunggah dihapus (best-effort) agar tidak jadi foto yatim.
 */
export async function simpanFotoOutlet(outletId: string, key: string): Promise<HasilSimpanFoto> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return { ok: false, pesan: akses.pesan };
  if (!skemaIdOutlet.safeParse(outletId).success || !polaKeyFoto(outletId).test(key)) {
    return { ok: false, pesan: "Path foto tidak valid." };
  }

  const supabase = await createClient();
  const { data: lama, error } = await supabase.rpc("simpan_foto_outlet", { p_id: outletId, p_foto_path: key });
  if (error) {
    await hapusFotoBilaTakDipakai(supabase, key);
    const h = galatDb("simpan foto", error);
    return { ok: false, pesan: h.pesan };
  }
  if (typeof lama === "string" && lama) await hapusFotoBilaTakDipakai(supabase, lama);

  segarkan(outletId);
  return { ok: true, pesan: "Foto outlet disimpan.", urlLihat: await buatUrlLihat(key) };
}

/** Unggah ke R2 gagal di tengah jalan (mis. koneksi putus): bersihkan objek yang mungkin sudah tertulis. */
export async function batalkanUnggahFoto(outletId: string, key: string): Promise<void> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return;
  if (!skemaIdOutlet.safeParse(outletId).success || !polaKeyFoto(outletId).test(key)) return;
  const supabase = await createClient();
  // Jangan pernah menghapus foto yang sedang dipakai outlet atau riwayat cek.
  await hapusFotoBilaTakDipakai(supabase, key);
}
