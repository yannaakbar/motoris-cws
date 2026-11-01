"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatTanggal } from "@/lib/format";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { createClient } from "@/lib/supabase/server";
import { skemaBukaKunci, skemaSetoran, type DataSetoran, type InputSetoran } from "@/lib/validasi/laporan";

export type HasilSetoran = { ok: true; data: DataSetoran } | { ok: false; pesan: string };

function argumen(d: { tanggal: string; jenis: string; uang_logam: number; pecahan: Record<string, number> }) {
  return { p_tanggal: d.tanggal, p_jenis: d.jenis, p_uang_logam: d.uang_logam, p_pecahan: d.pecahan };
}

/** Angka setoran dari server tanpa menyimpan/mengunci. */
export async function pratinjauSetoran(input: InputSetoran): Promise<HasilSetoran> {
  await wajibPeran("admin");
  const cek = skemaSetoran.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pratinjau_setoran", argumen(cek.data));
  if (error) return galatDb("laporan", "pratinjau setoran", error);
  return { ok: true, data: data as DataSetoran };
}

/** Cetak: hitung baru dari rekap, simpan riwayat; rokok mengunci rekap tanggal itu (keputusan No. 25). */
export async function cetakSetoran(input: InputSetoran): Promise<HasilSetoran> {
  await wajibPeran("admin");
  const cek = skemaSetoran.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("catat_cetak_setoran", argumen(cek.data));
  if (error) return galatDb("laporan", "cetak setoran", error);
  revalidatePath("/admin/laporan");
  return { ok: true, data: data as DataSetoran };
}

export async function bukaKunciRekap(input: { tanggal: string; alasan: string }): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaBukaKunci.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const supabase = await createClient();
  const { error } = await supabase.rpc("buka_kunci_rekap", { p_tanggal: cek.data.tanggal, p_alasan: cek.data.alasan });
  if (error) return galatDb("laporan", "buka kunci rekap", error);
  revalidatePath("/admin/laporan");
  return { ok: true, pesan: `Kunci rekap ${formatTanggal(cek.data.tanggal)} dibuka. Motoris bisa mengubah rekap hari itu lagi.` };
}
