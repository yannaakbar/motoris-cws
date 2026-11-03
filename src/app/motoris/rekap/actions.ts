"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { createClient } from "@/lib/supabase/server";
import { skemaDataRekap, type DataRekap, type RingkasanRekap } from "@/lib/validasi/rekap";

// Motoris hanya untuk dirinya & hari ini (WIB): ditentukan di fungsi Postgres, bukan dari input.
export async function simpanRekapHarian(data: DataRekap): Promise<HasilAksi & { ringkasan?: RingkasanRekap | null }> {
  await wajibPeran("motoris");
  const hasil = skemaDataRekap.safeParse(data);
  if (!hasil.success) return galatZod(hasil.error.issues);

  const supabase = await createClient();
  const { data: rekapId, error } = await supabase.rpc("simpan_rekap_harian", { p_data: hasil.data });
  if (error) return galatDb("rekap", "simpan rekap motoris", error);

  // Rekap sudah tersimpan: gagal membaca ringkasan tidak boleh dilaporkan sebagai gagal simpan.
  const { data: baris, error: galatBaca } = await supabase
    .from("v_rekap_harian_total")
    .select("tanggal, call, total_qty_rokok, total_nominal_rokok, tunai_gonusa, dibuat_pada, diubah_pada")
    .eq("id", rekapId as string)
    .maybeSingle<{
      tanggal: string;
      call: number;
      total_qty_rokok: number;
      total_nominal_rokok: number;
      tunai_gonusa: number;
      dibuat_pada: string;
      diubah_pada: string;
    }>();
  if (galatBaca) console.error("[rekap] baca ringkasan gagal", { code: galatBaca.code ?? "tanpa_kode", message: galatBaca.message ?? null });
  const ringkasan: RingkasanRekap | null = baris
    ? {
        tanggal: baris.tanggal,
        call: baris.call,
        total_qty_rokok: baris.total_qty_rokok,
        total_nominal_rokok: Number(baris.total_nominal_rokok),
        tunai_gonusa: Number(baris.tunai_gonusa),
        // Baris baru: kedua kolom sama (now() satu transaksi). Update lewat trigger set_diubah_pada.
        diperbarui: baris.diubah_pada !== baris.dibuat_pada,
      }
    : null;

  revalidatePath("/motoris/rekap");
  revalidatePath("/motoris/stok");
  revalidatePath("/motoris/kpi");
  revalidatePath("/motoris");
  return { ok: true, pesan: "Rekap tersimpan.", ringkasan };
}
