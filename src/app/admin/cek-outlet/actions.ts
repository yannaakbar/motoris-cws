"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { cekPeranAksi } from "@/lib/auth/sesi";
import { buatUrlLihat } from "@/lib/r2/foto";
import { hapusFotoBilaTakDipakai } from "@/lib/r2/hapus-aman";
import { createClient } from "@/lib/supabase/server";
import {
  skemaDaftarCek,
  skemaHasilCek,
  skemaIdsOutlet,
  skemaUrutan,
  skemaUuid,
  type InputDaftarCek,
  type InputHasilCek,
} from "@/lib/validasi/cek-outlet";
import { polaKeyFoto, type HalamanOutlet, type TitikOutlet } from "@/lib/validasi/outlet";

export type HasilAksiCek = { ok: true; pesan: string; id?: string } | { ok: false; pesan: string };

type InfoGalat = { code?: string; message?: string };

function gagal(pesan: string): HasilAksiCek {
  return { ok: false, pesan };
}

function galatDb(langkah: string, error: InfoGalat): HasilAksiCek {
  if (error.code === "P0001" || error.code === "P0002") return gagal(error.message ?? "Permintaan ditolak.");
  if (error.code === "42501") return gagal("Akses ditolak.");
  console.error(`[cek-outlet] ${langkah} gagal`, { code: error.code ?? "tanpa_kode", message: error.message ?? null });
  return gagal(PESAN_GALAT_SISTEM);
}

function segarkan(cekId?: string, outletIds: string[] = []) {
  revalidatePath("/admin/cek-outlet");
  if (cekId) revalidatePath(`/admin/cek-outlet/${cekId}`);
  for (const id of outletIds) revalidatePath(`/admin/outlet/${id}`);
}

async function siapkan(): Promise<{ ok: true; supabase: Awaited<ReturnType<typeof createClient>> } | { ok: false; pesan: string }> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return { ok: false, pesan: akses.pesan };
  return { ok: true, supabase: await createClient() };
}

// ---------- Daftar ----------
export async function buatDaftarCek(input: InputDaftarCek, outletIds: string[]): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  const d = skemaDaftarCek.safeParse(input);
  if (!d.success) return gagal(d.error.issues[0].message);
  const ids = skemaIdsOutlet.safeParse([...new Set(outletIds)]);
  if (!ids.success) return gagal(ids.error.issues[0].message);

  const { data, error } = await s.supabase.rpc("buat_cek_outlet", {
    p_nama: d.data.nama,
    p_tanggal_rencana: d.data.tanggal_rencana,
    p_outlet_ids: ids.data,
  });
  if (error) return galatDb("buat", error);
  segarkan();
  return { ok: true, pesan: "Daftar cek dibuat.", id: data as string };
}

export async function ubahDaftarCek(cekId: string, input: InputDaftarCek): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success) return gagal("Daftar cek tidak ditemukan.");
  const d = skemaDaftarCek.safeParse(input);
  if (!d.success) return gagal(d.error.issues[0].message);
  const { error } = await s.supabase.rpc("ubah_cek_outlet", {
    p_cek_id: cekId,
    p_nama: d.data.nama,
    p_tanggal_rencana: d.data.tanggal_rencana,
  });
  if (error) return galatDb("ubah", error);
  segarkan(cekId);
  return { ok: true, pesan: "Daftar cek disimpan." };
}

export async function tambahOutletCek(cekId: string, outletIds: string[]): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success) return gagal("Daftar cek tidak ditemukan.");
  const ids = skemaIdsOutlet.safeParse([...new Set(outletIds)]);
  if (!ids.success) return gagal(ids.error.issues[0].message);
  const { data, error } = await s.supabase.rpc("tambah_outlet_cek", { p_cek_id: cekId, p_outlet_ids: ids.data });
  if (error) return galatDb("tambah outlet", error);
  segarkan(cekId);
  const n = data as number;
  return { ok: true, pesan: n === 0 ? "Semua outlet terpilih sudah ada di daftar." : `${n} outlet ditambahkan.` };
}

export async function hapusItemCek(cekId: string, itemId: string): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success || !skemaUuid.safeParse(itemId).success) return gagal("Outlet tidak ditemukan.");
  const { error } = await s.supabase.rpc("hapus_item_cek", { p_cek_id: cekId, p_item_ids: [itemId] });
  if (error) return galatDb("hapus item", error);
  segarkan(cekId);
  return { ok: true, pesan: "Outlet dihapus dari daftar." };
}

export async function simpanUrutanCek(cekId: string, itemIds: string[]): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success) return gagal("Daftar cek tidak ditemukan.");
  const ids = skemaUrutan.safeParse(itemIds);
  if (!ids.success) return gagal("Urutan tidak valid.");
  const { error } = await s.supabase.rpc("simpan_urutan_cek", { p_cek_id: cekId, p_item_ids: ids.data });
  if (error) return galatDb("simpan urutan", error);
  segarkan(cekId);
  return { ok: true, pesan: "Urutan kunjungan disimpan." };
}

export async function selesaikanCek(cekId: string): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success) return gagal("Daftar cek tidak ditemukan.");
  const { error } = await s.supabase.rpc("selesaikan_cek", { p_cek_id: cekId });
  if (error) return galatDb("selesaikan", error);
  segarkan(cekId);
  return { ok: true, pesan: "Daftar cek diselesaikan." };
}

export async function bukaKembaliCek(cekId: string): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success) return gagal("Daftar cek tidak ditemukan.");
  const { error } = await s.supabase.rpc("buka_kembali_cek", { p_cek_id: cekId });
  if (error) return galatDb("buka kembali", error);
  segarkan(cekId);
  return { ok: true, pesan: "Daftar cek dibuka kembali." };
}

export async function hapusDaftarCek(cekId: string): Promise<HasilAksiCek> {
  const s = await siapkan();
  if (!s.ok) return gagal(s.pesan);
  if (!skemaUuid.safeParse(cekId).success) return gagal("Daftar cek tidak ditemukan.");
  const { error } = await s.supabase.rpc("hapus_cek_outlet", { p_cek_id: cekId });
  if (error) return galatDb("hapus daftar", error);
  segarkan();
  return { ok: true, pesan: "Daftar cek dihapus." };
}

// ---------- Hasil cek ----------
export type HasilCatatCek =
  | { ok: true; pesan: string; fotoUtama: boolean }
  | { ok: false; pesan: string; galat?: Partial<Record<"status" | "alasan" | "catatan", string>> };

/**
 * Simpan hasil cek (pertama atau koreksi). Foto (sudah diunggah ke R2) ikut dicatat; foto lama yang
 * dilepas baris ini dihapus dari R2 hanya bila tidak dirujuk outlet/riwayat cek lain (foto_masih_dipakai).
 * Bila pencatatan gagal, foto baru dihapus dengan aturan yang sama.
 */
export async function catatHasilCek(outletId: string, input: InputHasilCek): Promise<HasilCatatCek> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return { ok: false, pesan: akses.pesan };
  const supabase = await createClient();
  const d = skemaHasilCek.safeParse(input);
  const fotoBaru = input.fotoPath ?? null;
  const fotoValid = !fotoBaru || (skemaUuid.safeParse(outletId).success && polaKeyFoto(outletId).test(fotoBaru));
  if (!d.success || !fotoValid) {
    if (fotoBaru && fotoValid) await hapusFotoBilaTakDipakai(supabase, fotoBaru);
    if (!fotoValid) return { ok: false, pesan: "Path foto tidak valid." };
    const isu = d.error!.issues[0];
    const kunci = isu.path[0];
    return {
      ok: false,
      pesan: isu.message,
      galat: kunci === "status" || kunci === "alasan" || kunci === "catatan" ? { [kunci]: isu.message } : undefined,
    };
  }
  const v = d.data;
  const { data, error } = await supabase.rpc("catat_hasil_cek", {
    p_item_id: v.itemId,
    p_status: v.status,
    p_catatan: v.catatan || null,
    p_foto_path: v.fotoPath,
    p_lat: v.lat,
    p_lng: v.lng,
    p_akurasi_m: v.akurasi === null ? null : Math.round(v.akurasi),
    p_keterangan_gps: v.keteranganGps,
    p_alasan: v.koreksi ? v.alasan : null,
  });
  if (error) {
    await hapusFotoBilaTakDipakai(supabase, fotoBaru);
    const h = galatDb("catat hasil", error);
    const pesan = h.ok ? PESAN_GALAT_SISTEM : h.pesan;
    return { ok: false, pesan, galat: pesan.includes("Alasan") ? { alasan: pesan } : undefined };
  }
  const hasil = data as { foto_lama: string[]; foto_utama: boolean };
  for (const path of hasil.foto_lama ?? []) await hapusFotoBilaTakDipakai(supabase, path);

  const { data: item } = await supabase.from("cek_outlet_item").select("cek_outlet_id").eq("id", v.itemId).maybeSingle();
  segarkan(item?.cek_outlet_id, [outletId]);
  return {
    ok: true,
    pesan: v.status === "belum" ? "Hasil cek dikosongkan." : v.koreksi ? "Koreksi hasil cek disimpan." : "Hasil cek disimpan.",
    fotoUtama: hasil.foto_utama,
  };
}

/** Foto batal dipakai (lembar ditutup tanpa simpan): hapus bila tidak dirujuk mana pun. */
export async function buangFotoCek(outletId: string, key: string): Promise<void> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return;
  if (!skemaUuid.safeParse(outletId).success || !polaKeyFoto(outletId).test(key)) return;
  await hapusFotoBilaTakDipakai(await createClient(), key);
}

/** Presigned GET 10 menit untuk foto item cek / outlet (dibuat saat lembar dibuka). */
export async function urlFotoCek(path: string): Promise<string | null> {
  const akses = await cekPeranAksi("admin");
  if (!akses.ok) return null;
  if (!/^outlet\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path)) return null;
  return buatUrlLihat(path);
}

// ---------- Pemilih outlet ----------
export type HasilCariOutlet = { ok: true; data: HalamanOutlet } | { ok: false; pesan: string };
export type FilterPemilih = { cari: string; zona: string; sektor: string };

const bersih = (v: string) => v.trim().slice(0, 100) || null;

/** Daftar outlet AKTIF (50/halaman) untuk dipilih; outlet tanpa titik GPS ikut tampil tapi tidak bisa dipilih. */
export async function cariOutletUntukCek(f: FilterPemilih, hal: number): Promise<HasilCariOutlet> {
  const s = await siapkan();
  if (!s.ok) return { ok: false, pesan: s.pesan };
  const { data, error } = await s.supabase.rpc("daftar_outlet", {
    p_zona: bersih(f.zona),
    p_sektor: bersih(f.sektor),
    p_status: "aktif",
    p_cari: bersih(f.cari),
    p_hal: Math.max(1, Math.floor(hal) || 1),
    p_per_hal: 50,
  });
  if (error) {
    const h = galatDb("cari outlet", error);
    return { ok: false, pesan: h.ok ? PESAN_GALAT_SISTEM : h.pesan };
  }
  return { ok: true, data: data as HalamanOutlet };
}

export type HasilTitikOutlet = { ok: true; data: TitikOutlet[] } | { ok: false; pesan: string };

/** Titik peta outlet aktif bertitik GPS untuk dipilih. */
export async function titikOutletUntukCek(f: FilterPemilih): Promise<HasilTitikOutlet> {
  const s = await siapkan();
  if (!s.ok) return { ok: false, pesan: s.pesan };
  const { data, error } = await s.supabase.rpc("daftar_titik_outlet", {
    p_zona: bersih(f.zona),
    p_sektor: bersih(f.sektor),
    p_status: "aktif",
    p_cari: bersih(f.cari),
  });
  if (error) {
    const h = galatDb("titik outlet", error);
    return { ok: false, pesan: h.ok ? PESAN_GALAT_SISTEM : h.pesan };
  }
  return { ok: true, data: data as TitikOutlet[] };
}
