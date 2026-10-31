"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { createClient } from "@/lib/supabase/server";
import { skemaDataRekap, type DataRekap } from "@/lib/validasi/rekap";

// Motoris hanya untuk dirinya & hari ini (WIB): ditentukan di fungsi Postgres, bukan dari input.
export async function simpanRekapHarian(data: DataRekap): Promise<HasilAksi> {
  await wajibPeran("motoris");
  const hasil = skemaDataRekap.safeParse(data);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("simpan_rekap_harian", { p_data: hasil.data });
  if (error) return galatDb("rekap", "simpan rekap motoris", error);

  revalidatePath("/motoris/rekap");
  revalidatePath("/motoris/stok");
  revalidatePath("/motoris/kpi");
  revalidatePath("/motoris");
  return { ok: true, pesan: "Rekap tersimpan." };
}
