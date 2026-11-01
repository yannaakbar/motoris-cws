"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { createClient } from "@/lib/supabase/server";
import {
  skemaAlasanInsentif,
  skemaGenerateInsentif,
  skemaTandaiDibayar,
  type HasilGenerate,
  type InputAlasanInsentif,
  type InputGenerateInsentif,
  type InputTandaiDibayar,
} from "@/lib/validasi/insentif";

function revalidasi() {
  revalidatePath("/admin/insentif");
  revalidatePath("/admin");
  revalidatePath("/motoris");
  revalidatePath("/motoris/kpi");
}

export async function generateInsentif(input: InputGenerateInsentif): Promise<HasilAksi & { peringatan?: string | null }> {
  await wajibPeran("admin");
  const cek = skemaGenerateInsentif.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const { periode_id, karyawan_id, timpa } = cek.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_insentif", {
    p_periode_id: periode_id,
    p_karyawan_id: karyawan_id,
    p_timpa: timpa,
  });
  if (error) return galatDb("insentif", "generate", error);
  revalidasi();
  const h = data as HasilGenerate;
  const bagian = [`${h.dibuat} dibuat`];
  if (timpa) bagian.push(`${h.ditimpa} digenerate ulang`);
  bagian.push(`${h.dilewati} dilewati`);
  return { ok: true, pesan: `Insentif: ${bagian.join(", ")}.`, peringatan: h.peringatan };
}

export async function tandaiDibayar(input: InputTandaiDibayar): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaTandaiDibayar.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tandai_insentif_dibayar", { p_ids: cek.data.ids, p_tanggal: cek.data.tanggal });
  if (error) return galatDb("insentif", "tandai dibayar", error);
  revalidasi();
  return { ok: true, pesan: `${Number(data ?? 0)} insentif ditandai dibayar.` };
}

export async function batalDibayar(input: InputAlasanInsentif): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaAlasanInsentif.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("batal_dibayar", { p_id: cek.data.id, p_alasan: cek.data.alasan });
  if (error) return galatDb("insentif", "batal dibayar", error);
  revalidasi();
  return { ok: true, pesan: "Pembayaran dibatalkan; insentif kembali belum dibayar." };
}

export async function hapusInsentif(input: InputAlasanInsentif): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaAlasanInsentif.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("hapus_insentif", { p_id: cek.data.id, p_alasan: cek.data.alasan });
  if (error) return galatDb("insentif", "hapus", error);
  revalidasi();
  return { ok: true, pesan: "Insentif dihapus (tercatat di audit)." };
}
