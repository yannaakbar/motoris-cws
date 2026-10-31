"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { createClient } from "@/lib/supabase/server";
import { LABEL_STATUS_KPI, skemaBatalkanOverride, skemaHitungUlang, skemaOverride, type InputOverride, type StatusKpi } from "@/lib/validasi/realisasi";

function revalidasi() {
  revalidatePath("/admin/realisasi-kpi");
  revalidatePath("/motoris/kpi");
}

export async function hitungUlangPeriode(input: { periode_id: string }): Promise<HasilAksi> {
  await wajibPeran("admin");
  const hasil = skemaHitungUlang.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hitung_ulang_realisasi", { p_periode_id: hasil.data.periode_id });
  if (error) return galatDb("realisasi", "hitung ulang", error);
  revalidasi();
  return { ok: true, pesan: `Realisasi dihitung ulang untuk ${Number(data ?? 0)} motoris (baris override dilewati).` };
}

export async function overrideRealisasi(input: InputOverride): Promise<HasilAksi> {
  await wajibPeran("admin");
  const hasil = skemaOverride.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);
  const { periode_id, karyawan_id, nilai, alasan } = hasil.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("override_realisasi", {
    p_periode_id: periode_id,
    p_karyawan_id: karyawan_id,
    p_nilai: nilai,
    p_alasan: alasan,
  });
  if (error) return galatDb("realisasi", "override", error);
  revalidasi();
  return { ok: true, pesan: `Override tersimpan. Status: ${LABEL_STATUS_KPI[data as StatusKpi] ?? data}.` };
}

export async function batalkanOverride(input: { periode_id: string; karyawan_id: string; alasan: string }): Promise<HasilAksi> {
  await wajibPeran("admin");
  const hasil = skemaBatalkanOverride.safeParse(input);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("batalkan_override", {
    p_periode_id: hasil.data.periode_id,
    p_karyawan_id: hasil.data.karyawan_id,
    p_alasan: hasil.data.alasan,
  });
  if (error) return galatDb("realisasi", "batalkan override", error);
  revalidasi();
  return { ok: true, pesan: "Override dibatalkan; realisasi dihitung ulang dari rekap." };
}
