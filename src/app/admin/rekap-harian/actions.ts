"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { muatFormRekap, type FormRekapAwal } from "@/lib/rekap/muat-form";
import { createClient } from "@/lib/supabase/server";
import { skemaHapusRekap, skemaKoreksiRekap, type DataRekap } from "@/lib/validasi/rekap";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidasi() {
  revalidatePath("/admin/rekap-harian");
  revalidatePath("/admin/realisasi-kpi");
  revalidatePath("/admin/bon-stok");
  revalidatePath("/motoris/rekap");
  revalidatePath("/motoris/stok");
  revalidatePath("/motoris/kpi");
}

/** Data form koreksi / tambah rekap terlewat untuk satu karyawan & tanggal. */
export async function muatFormKoreksi(karyawanId: string, tanggal: string): Promise<FormRekapAwal | null> {
  await wajibPeran("admin");
  if (!UUID.test(karyawanId) || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return null;
  const supabase = await createClient();
  return muatFormRekap(supabase, karyawanId, tanggal);
}

export async function koreksiRekap(input: { karyawan_id: string; tanggal: string; data: DataRekap; alasan: string }): Promise<HasilAksi> {
  await wajibPeran("admin");
  const hasil = skemaKoreksiRekap.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);
  const { karyawan_id, tanggal, data, alasan } = hasil.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("koreksi_rekap", {
    p_karyawan_id: karyawan_id,
    p_tanggal: tanggal,
    p_data: data,
    p_alasan: alasan,
  });
  if (error) return galatDb("rekap", "koreksi rekap", error);
  revalidasi();
  return { ok: true, pesan: "Rekap tersimpan dan realisasi dihitung ulang." };
}

export async function hapusRekap(input: { id: string; alasan: string }): Promise<HasilAksi> {
  await wajibPeran("admin");
  const hasil = skemaHapusRekap.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("hapus_rekap", { p_id: hasil.data.id, p_alasan: hasil.data.alasan });
  if (error) return galatDb("rekap", "hapus rekap", error);
  revalidasi();
  return { ok: true, pesan: "Rekap dihapus; stok dikembalikan dan realisasi dihitung ulang." };
}
