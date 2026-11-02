"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import {
  skemaGenerateBon,
  skemaHapusPenambahan,
  skemaSimpanBonKaryawan,
  skemaSisaPembawaan,
  skemaUbahFlatTotal,
  type InputGenerateBon,
  type InputSimpanBonKaryawan,
  type InputSisaPembawaan,
  type InputUbahFlatTotal,
} from "@/lib/validasi/bon-stok";

export type HasilAksiBon = { ok: true; pesan: string } | { ok: false; pesan: string };

type InfoGalat = { code?: string; message?: string; details?: string | null };

function gagal(pesan: string): HasilAksiBon {
  return { ok: false, pesan };
}

function galatDb(langkah: string, error: InfoGalat): HasilAksiBon {
  // Pesan P0001/P0002 ditulis ramah di fungsi Postgres (mis. "D SUPER: sisa menjadi -1 (...). Bon awal minimal 5.").
  if (error.code === "P0001" || error.code === "P0002") return gagal(error.message ?? PESAN_GALAT_SISTEM);
  if (error.code === "23514" || error.code === "22P02") return gagal("Ada jumlah yang tidak valid. Periksa kembali.");
  if (error.code === "23505") return gagal("Bon baru saja diubah dari tempat lain. Muat ulang lalu coba lagi.");
  if (error.code === "42501") return gagal("Akses ditolak.");
  console.error(`[bon-stok] ${langkah} gagal`, {
    code: error.code ?? "tanpa_kode",
    message: error.message ?? null,
    details: error.details ?? null,
  });
  return gagal(PESAN_GALAT_SISTEM);
}

function galatZod(issues: { message: string }[]): HasilAksiBon {
  return gagal(issues[0]?.message ?? "Data tidak valid.");
}

function revalidasi() {
  revalidatePath("/admin/bon-stok");
  revalidatePath("/motoris/stok");
}

// ---------- 1. Generate bon awal ----------
export async function generateBonAwal(input: InputGenerateBon): Promise<HasilAksiBon> {
  await wajibPeran("admin");
  const hasil = skemaGenerateBon.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);
  const { tanggal, items, karyawan_ids } = hasil.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_bon_awal", {
    p_tanggal: tanggal,
    p_items: items,
    p_karyawan_ids: karyawan_ids,
  });
  if (error || !data) return galatDb("generate bon awal", error ?? {});
  revalidasi();
  const { dibuat, dilewati, flat_diubah } = data as { dibuat: number; dilewati: number; flat_diubah?: number };
  // Qty 0 + flat total tidak membuat bon awal; yang tersimpan hanya flat total.
  if (!dibuat && !dilewati && flat_diubah) return { ok: true, pesan: `Flat total tersimpan (${flat_diubah} produk).` };
  return {
    ok: true,
    pesan: `Bon awal dibuat: ${dibuat}${dilewati ? `, ${dilewati} dilewati karena sudah ada` : ""}${flat_diubah ? `, flat total ${flat_diubah} produk tersimpan` : ""}.`,
  };
}

// ---------- 2 & 3. Edit bon awal + penambahan satu karyawan ----------
export async function simpanBonKaryawan(input: InputSimpanBonKaryawan): Promise<HasilAksiBon> {
  await wajibPeran("admin");
  const hasil = skemaSimpanBonKaryawan.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);
  const { tanggal, karyawan_id, items } = hasil.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("simpan_bon_karyawan", {
    p_tanggal: tanggal,
    p_karyawan_id: karyawan_id,
    p_items: items,
  });
  if (error || !data) return galatDb("simpan bon karyawan", error ?? {});
  revalidasi();
  const { diubah, ditambah } = data as { diubah: number; ditambah: number };
  const bagian = [];
  if (diubah) bagian.push(`${diubah} bon awal diubah`);
  if (ditambah) bagian.push(`${ditambah} penambahan dicatat`);
  return { ok: true, pesan: bagian.length ? `Tersimpan: ${bagian.join(", ")}.` : "Tidak ada perubahan." };
}

export async function hapusPenambahan(input: { id: string }): Promise<HasilAksiBon> {
  await wajibPeran("admin");
  const hasil = skemaHapusPenambahan.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("hapus_penambahan", { p_id: hasil.data.id });
  if (error) return galatDb("hapus penambahan", error);
  revalidasi();
  return { ok: true, pesan: "Penambahan dihapus." };
}

// ---------- Flat total per tanggal (keputusan No. 32) ----------
export async function ubahFlatTotal(input: InputUbahFlatTotal): Promise<HasilAksiBon> {
  await wajibPeran("admin");
  const hasil = skemaUbahFlatTotal.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("ubah_flat_total", {
    p_tanggal: hasil.data.tanggal,
    p_produk_id: hasil.data.produk_id,
    p_flat_total: hasil.data.flat_total,
  });
  if (error) return galatDb("ubah flat total", error);
  revalidasi();
  return { ok: true, pesan: hasil.data.flat_total === null ? "Flat total dikosongkan, kembali ke aturan lama." : "Flat total tersimpan." };
}

// ---------- 4. Sisa pembawaan ----------
export async function simpanSisaPembawaan(input: InputSisaPembawaan): Promise<HasilAksiBon> {
  await wajibPeran("admin");
  const hasil = skemaSisaPembawaan.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("simpan_sisa_pembawaan", {
    p_tanggal: hasil.data.tanggal,
    p_items: hasil.data.items,
  });
  if (error) return galatDb("simpan sisa pembawaan", error);
  revalidasi();
  return { ok: true, pesan: `Sisa pembawaan tersimpan (${Number(data ?? 0)} produk diubah).` };
}
