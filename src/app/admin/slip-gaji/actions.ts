"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { simpanPdfSlip } from "@/lib/slip/buat-pdf";
import { BUCKET_SLIP, UMUR_SIGNED_URL } from "@/lib/slip/konstanta";
import { createClient } from "@/lib/supabase/server";
import {
  skemaAlasanSlip,
  skemaFinalkan,
  skemaGenerateSlip,
  skemaIdSlip,
  skemaPeriodeGaji,
  skemaTandaiSlip,
  skemaUbahDraft,
  type HasilGenerateSlip,
  type InputAlasanSlip,
  type InputFinalkan,
  type InputGenerateSlip,
  type InputPeriodeGaji,
  type InputTandaiSlip,
  type InputUbahDraft,
} from "@/lib/validasi/slip";

function revalidasi() {
  revalidatePath("/admin/slip-gaji");
  revalidatePath("/admin/insentif");
  revalidatePath("/admin");
  revalidatePath("/motoris");
  revalidatePath("/motoris/akun");
  revalidatePath("/motoris/kpi");
}

export async function simpanPeriodeGaji(input: InputPeriodeGaji): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaPeriodeGaji.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const d = cek.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("simpan_periode_gaji", {
    p_bulan: d.bulan,
    p_tahun: d.tahun,
    p_tgl_mulai: d.tgl_mulai,
    p_tgl_selesai: d.tgl_selesai,
    p_tanggal_bayar: d.tanggal_bayar,
    p_hk_target: d.hk_target,
  });
  if (error) return galatDb("slip", "simpan periode gaji", error);
  revalidasi();
  const h = data as { dihitung_ulang: number; hk_manual: number };
  const tambahan = h.dihitung_ulang ? ` ${h.dihitung_ulang} slip draft dihitung ulang.` : "";
  return { ok: true, pesan: `Periode gaji tersimpan.${tambahan}` };
}

export async function generateSlip(input: InputGenerateSlip): Promise<HasilAksi & { peringatan?: string[] }> {
  await wajibPeran("admin");
  const cek = skemaGenerateSlip.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_slip", {
    p_bulan: cek.data.bulan,
    p_tahun: cek.data.tahun,
    p_karyawan_id: cek.data.karyawan_id,
  });
  if (error) return galatDb("slip", "generate", error);
  revalidasi();
  const h = data as HasilGenerateSlip;
  return { ok: true, pesan: `Slip gaji: ${h.dibuat} dibuat, ${h.dilewati} dilewati (sudah ada).`, peringatan: h.peringatan };
}

export async function ubahSlipDraft(input: InputUbahDraft): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaUbahDraft.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("ubah_slip_draft", {
    p_id: cek.data.id,
    p_hk_target: cek.data.hk_target,
    p_hk_aktual: cek.data.hk_aktual,
    p_pph21: cek.data.pph21,
  });
  if (error) return galatDb("slip", "ubah draft", error);
  revalidasi();
  return { ok: true, pesan: "Slip draft disimpan dan dihitung ulang." };
}

export async function finalkanSlip(input: InputFinalkan): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaFinalkan.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("finalkan_slip", { p_ids: cek.data.ids });
  if (error) return galatDb("slip", "finalkan", error);
  revalidasi();
  return { ok: true, pesan: `${Number(data ?? 0)} slip difinalkan.` };
}

// Status dibayar disimpan dulu (satu transaksi), lalu PDF dibuat per slip. PDF yang gagal bisa dibuat ulang.
export async function tandaiSlipDibayar(input: InputTandaiSlip): Promise<HasilAksi & { pdfGagal?: number }> {
  await wajibPeran("admin");
  const cek = skemaTandaiSlip.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tandai_slip_dibayar", { p_ids: cek.data.ids, p_tanggal: cek.data.tanggal });
  if (error) return galatDb("slip", "tandai dibayar", error);
  let gagal = 0;
  for (const id of cek.data.ids) {
    if (!(await simpanPdfSlip(supabase, id)).ok) gagal++;
  }
  revalidasi();
  const pesan = `${Number(data ?? 0)} slip ditandai dibayar.`;
  if (gagal) return { ok: true, pesan: `${pesan} PDF gagal dibuat untuk ${gagal} slip; tekan "Buat ulang PDF".`, pdfGagal: gagal };
  return { ok: true, pesan: `${pesan} PDF slip tersimpan.` };
}

export async function batalFinal(input: InputAlasanSlip): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaAlasanSlip.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("batal_final", { p_id: cek.data.id, p_alasan: cek.data.alasan });
  if (error) return galatDb("slip", "batal final", error);
  revalidasi();
  return { ok: true, pesan: "Slip kembali menjadi draft." };
}

export async function batalSlipDibayar(input: InputAlasanSlip): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaAlasanSlip.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("batal_slip_dibayar", { p_id: cek.data.id, p_alasan: cek.data.alasan });
  if (error) return galatDb("slip", "batal dibayar", error);
  revalidasi();
  return { ok: true, pesan: "Pembayaran dibatalkan; slip kembali final." };
}

export async function hapusSlip(input: InputAlasanSlip): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaAlasanSlip.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("hapus_slip", { p_id: cek.data.id, p_alasan: cek.data.alasan });
  if (error) return galatDb("slip", "hapus", error);
  revalidasi();
  return { ok: true, pesan: "Slip draft dihapus (tercatat di audit)." };
}

export async function buatUlangPdf(id: string): Promise<HasilAksi> {
  await wajibPeran("admin");
  const cek = skemaIdSlip.safeParse(id);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const hasil = await simpanPdfSlip(supabase, cek.data);
  if (!hasil.ok) return { ok: false, pesan: hasil.pesan };
  revalidasi();
  return { ok: true, pesan: "PDF slip dibuat ulang." };
}

/** Signed URL 60 detik untuk PDF slip yang sudah dibayar. */
export async function unduhPdfSlip(id: string): Promise<HasilAksi & { url?: string }> {
  await wajibPeran("admin");
  const cek = skemaIdSlip.safeParse(id);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data: slip, error } = await supabase
    .from("slip_gaji")
    .select("pdf_path, status")
    .eq("id", cek.data)
    .is("dihapus_pada", null)
    .maybeSingle<{ pdf_path: string | null; status: string }>();
  if (error) return galatDb("slip", "unduh", error);
  if (!slip || slip.status !== "dibayar" || !slip.pdf_path) return { ok: false, pesan: "PDF belum tersedia; buat ulang PDF dulu." };
  const url = await supabase.storage.from(BUCKET_SLIP).createSignedUrl(slip.pdf_path, UMUR_SIGNED_URL, { download: true });
  if (url.error || !url.data) return { ok: false, pesan: "PDF tidak ditemukan; buat ulang PDF." };
  return { ok: true, pesan: "Mengunduh PDF.", url: url.data.signedUrl };
}
