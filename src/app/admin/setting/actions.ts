"use server";

import { revalidatePath } from "next/cache";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatPeriode } from "@/lib/format";
import { galatDb, galatZod, type HasilAksi } from "@/lib/rekap/galat";
import { BUCKET_ASET } from "@/lib/slip/konstanta";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  labelBerlakuSlip,
  skemaAturanInsentif,
  skemaHapusAturan,
  skemaIdParameter,
  skemaParameterGaji,
  skemaPratinjau,
  skemaSettingUmum,
  tanggalBerlaku,
  type DataParameterGaji,
  type InputAturanInsentif,
  type InputParameterGaji,
  type InputPratinjau,
  type InputSettingUmum,
  type KomponenSlip,
  type PeriodeTerdampak,
} from "@/lib/validasi/setting";
import { KOLOM_ASET, LABEL_ASET, cekFileAset, skemaJenisAset } from "@/lib/validasi/slip";

type InfoGalat = { code?: string; message?: string; details?: string | null };

export type HasilSimpan = { ok: true; pesan: string } | { ok: false; pesan: string; galat?: GalatField };
export type HasilPratinjau = { ok: true; komponen: KomponenSlip } | { ok: false; pesan: string };
export type HasilAturan =
  | { ok: true; pesan: string; penentuBerubah: boolean; periodeTerdampak: PeriodeTerdampak[] }
  | { ok: false; pesan: string };

const PERIKSA_FORM = "Periksa kembali isian form.";

function galatParameter(langkah: string, error: InfoGalat): HasilSimpan {
  if (error.code === "23505") {
    return { ok: false, pesan: "Sudah ada parameter untuk slip bulan itu. Pilih bulan lain.", galat: { bulan: "Bulan slip sudah dipakai baris lain" } };
  }
  return galatDb("setting", langkah, error);
}

function kolomParameter(d: DataParameterGaji) {
  const { bulan, tahun, ...nilai } = d;
  return { berlaku_mulai: tanggalBerlaku(bulan, tahun), ...nilai };
}

// ---------- Parameter gaji ----------

export async function tambahParameterGaji(input: InputParameterGaji): Promise<HasilSimpan> {
  await wajibPeran("admin");
  const cek = skemaParameterGaji.safeParse(input);
  if (!cek.success) return { ok: false, pesan: PERIKSA_FORM, galat: galatPerField(cek.error.issues) };

  const supabase = await createClient();
  const { error } = await supabase.from("parameter_gaji").insert(kolomParameter(cek.data));
  if (error) return galatParameter("tambah parameter gaji", error);
  revalidatePath("/admin/setting");
  return { ok: true, pesan: `Parameter gaji tersimpan: ${labelBerlakuSlip(cek.data.bulan, cek.data.tahun)}.` };
}

export async function editParameterGaji(id: string, input: InputParameterGaji): Promise<HasilSimpan> {
  await wajibPeran("admin");
  if (!skemaIdParameter.safeParse(id).success) return { ok: false, pesan: "Parameter gaji tidak ditemukan. Muat ulang halaman." };
  const cek = skemaParameterGaji.safeParse(input);
  if (!cek.success) return { ok: false, pesan: PERIKSA_FORM, galat: galatPerField(cek.error.issues) };

  // Trigger parameter_gaji_jaga menolak baris yang sudah dipakai slip.
  const supabase = await createClient();
  const { data, error } = await supabase.from("parameter_gaji").update(kolomParameter(cek.data)).eq("id", id).select("id");
  if (error) return galatParameter("edit parameter gaji", error);
  if (!data?.length) return { ok: false, pesan: "Parameter gaji tidak ditemukan. Muat ulang halaman." };
  revalidatePath("/admin/setting");
  return { ok: true, pesan: `Parameter gaji diperbarui: ${labelBerlakuSlip(cek.data.bulan, cek.data.tahun)}.` };
}

export async function hapusParameterGaji(id: string): Promise<HasilSimpan> {
  await wajibPeran("admin");
  if (!skemaIdParameter.safeParse(id).success) return { ok: false, pesan: "Parameter gaji tidak ditemukan. Muat ulang halaman." };

  const supabase = await createClient();
  const { count: sisa } = await supabase.from("parameter_gaji").select("id", { count: "exact", head: true }).neq("id", id);
  if (!sisa) return { ok: false, pesan: "Parameter gaji terakhir tidak bisa dihapus; slip butuh minimal satu baris." };

  const { data, error } = await supabase.from("parameter_gaji").delete().eq("id", id).select("id");
  if (error) return galatParameter("hapus parameter gaji", error);
  if (!data?.length) return { ok: false, pesan: "Parameter gaji tidak ditemukan. Muat ulang halaman." };
  revalidatePath("/admin/setting");
  return { ok: true, pesan: "Parameter gaji dihapus." };
}

// Hitungan selalu di server: public.pratinjau_slip (baris tersimpan) / pratinjau_slip_nilai (isian form).
export async function pratinjauSlip(input: InputPratinjau): Promise<HasilPratinjau> {
  await wajibPeran("admin");
  const cek = skemaPratinjau.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const { parameter_id, nilai, hk_aktual, bank_bca } = cek.data;

  const supabase = await createClient();
  const { data, error } = parameter_id
    ? await supabase.rpc("pratinjau_slip", { p_parameter_id: parameter_id, p_hk_aktual: hk_aktual, p_bank_bca: bank_bca })
    : await supabase.rpc("pratinjau_slip_nilai", { p_nilai: nilai, p_hk_aktual: hk_aktual, p_bank_bca: bank_bca });
  if (error) return galatDb("setting", "pratinjau slip", error);
  return { ok: true, komponen: data as KomponenSlip };
}

// ---------- Aturan insentif ----------

type HasilRpcAturan = { berubah: boolean; penentu_berubah: boolean; periode_terdampak: PeriodeTerdampak[] };

function revalidasiAturan() {
  revalidatePath("/admin/setting");
}

export async function simpanAturanInsentif(input: InputAturanInsentif): Promise<HasilAturan> {
  await wajibPeran("admin");
  const cek = skemaAturanInsentif.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);
  const { periode_id, aturan } = cek.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("simpan_aturan_insentif", { p_periode_id: periode_id, p_aturan: aturan });
  if (error) return galatDb("setting", "simpan aturan insentif", error);
  const hasil = data as HasilRpcAturan;
  revalidasiAturan();
  if (!hasil.berubah) return { ok: true, pesan: "Tidak ada perubahan.", penentuBerubah: false, periodeTerdampak: [] };
  return {
    ok: true,
    pesan: periode_id ? "Aturan khusus periode tersimpan." : "Aturan default tersimpan.",
    penentuBerubah: hasil.penentu_berubah,
    periodeTerdampak: hasil.periode_terdampak,
  };
}

export async function hapusAturanPeriode(input: { periode_id: string }): Promise<HasilAturan> {
  await wajibPeran("admin");
  const cek = skemaHapusAturan.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hapus_aturan_insentif_periode", { p_periode_id: cek.data.periode_id });
  if (error) return galatDb("setting", "hapus aturan periode", error);
  const hasil = data as HasilRpcAturan;
  revalidasiAturan();
  return {
    ok: true,
    pesan: "Aturan khusus dihapus; periode kembali memakai aturan default.",
    penentuBerubah: hasil.penentu_berubah,
    periodeTerdampak: hasil.periode_terdampak,
  };
}

// Keputusan No. 24e: perubahan KPI penentu tidak otomatis menghitung ulang realisasi.
export async function hitungUlangSetelahAturan(input: { periode_id: string }): Promise<HasilSimpan> {
  await wajibPeran("admin");
  const cek = skemaHapusAturan.safeParse(input);
  if (!cek.success) return galatZod(cek.error.issues);

  const supabase = await createClient();
  const { data: periode } = await supabase
    .from("periode_kpi")
    .select("bulan, tahun")
    .eq("id", cek.data.periode_id)
    .maybeSingle<{ bulan: number; tahun: number }>();
  const { data, error } = await supabase.rpc("hitung_ulang_realisasi", { p_periode_id: cek.data.periode_id });
  if (error) return galatDb("setting", "hitung ulang realisasi", error);
  revalidatePath("/admin/realisasi-kpi");
  revalidatePath("/admin");
  revalidatePath("/motoris/kpi");
  const nama = periode ? formatPeriode(periode.bulan, periode.tahun) : "periode";
  return { ok: true, pesan: `Realisasi ${nama} dihitung ulang untuk ${Number(data ?? 0)} motoris (baris override dilewati).` };
}

// ---------- Setting umum ----------

export async function simpanSettingUmum(input: InputSettingUmum): Promise<HasilSimpan> {
  await wajibPeran("admin");
  const cek = skemaSettingUmum.safeParse(input);
  if (!cek.success) return { ok: false, pesan: PERIKSA_FORM, galat: galatPerField(cek.error.issues) };
  const d = cek.data;

  const supabase = await createClient();
  const { data: lama } = await supabase.from("setting_umum").select("produk_nplus_id").eq("id", 1).maybeSingle<{ produk_nplus_id: string | null }>();
  // Produk N+ yang sudah terpasang lalu dinonaktifkan tetap boleh dibiarkan; produk baru harus aktif.
  if (d.produk_nplus_id && d.produk_nplus_id !== lama?.produk_nplus_id) {
    const { data: produk } = await supabase
      .from("produk")
      .select("id")
      .eq("id", d.produk_nplus_id)
      .eq("is_active", true)
      .in("kategori", ["rokok", "gonusa"])
      .maybeSingle();
    if (!produk) return { ok: false, pesan: "Produk N+ harus produk aktif.", galat: { produk_nplus_id: "Pilih produk aktif" } };
  }

  const { data, error } = await supabase.from("setting_umum").update(d).eq("id", 1).select("id");
  if (error) return galatDb("setting", "simpan setting umum", error);
  if (!data?.length) return { ok: false, pesan: "Setting umum belum ada di database. Hubungi pengembang." };
  revalidatePath("/admin/setting");
  revalidatePath("/motoris/rekap");
  revalidatePath("/admin/rekap-harian");
  return { ok: true, pesan: "Setting umum tersimpan." };
}

// ---------- Aset slip (gambar header, footer, tanda tangan) ----------

export async function unggahAsetSlip(formData: FormData): Promise<HasilAksi> {
  await wajibPeran("admin");
  const jenis = skemaJenisAset.safeParse(formData.get("jenis"));
  if (!jenis.success) return galatZod(jenis.error.issues);
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, pesan: "Pilih file gambar" };
  const salah = cekFileAset(file);
  if (salah) return { ok: false, pesan: salah };

  const kolom = KOLOM_ASET[jenis.data];
  const supabase = await createClient();
  const { data: lama, error: galatLama } = await supabase.from("setting_umum").select(kolom).eq("id", 1).maybeSingle<Record<string, string | null>>();
  if (galatLama) return galatDb("setting", "baca aset slip", galatLama);

  // Nama baru setiap unggah agar pratinjau/PDF tidak memakai cache gambar lama.
  const path = `${jenis.data}-${Date.now()}.${file.type === "image/png" ? "png" : "jpg"}`;
  const unggah = await supabase.storage.from(BUCKET_ASET).upload(path, file, { contentType: file.type, upsert: false });
  if (unggah.error) {
    console.error("[setting] unggah aset slip gagal", { message: unggah.error.message });
    return { ok: false, pesan: "Gambar gagal diunggah. Coba lagi." };
  }
  const { data, error } = await supabase.from("setting_umum").update({ [kolom]: path }).eq("id", 1).select("id");
  if (error || !data?.length) {
    await supabase.storage.from(BUCKET_ASET).remove([path]);
    return error ? galatDb("setting", "simpan aset slip", error) : { ok: false, pesan: "Setting umum belum ada di database. Hubungi pengembang." };
  }
  const pathLama = lama?.[kolom];
  if (pathLama) await supabase.storage.from(BUCKET_ASET).remove([pathLama]);
  revalidatePath("/admin/setting");
  return { ok: true, pesan: `${LABEL_ASET[jenis.data]} tersimpan.` };
}

export async function hapusAsetSlip(jenisInput: string): Promise<HasilAksi> {
  await wajibPeran("admin");
  const jenis = skemaJenisAset.safeParse(jenisInput);
  if (!jenis.success) return galatZod(jenis.error.issues);

  const kolom = KOLOM_ASET[jenis.data];
  const supabase = await createClient();
  const { data: lama, error: galatLama } = await supabase.from("setting_umum").select(kolom).eq("id", 1).maybeSingle<Record<string, string | null>>();
  if (galatLama) return galatDb("setting", "baca aset slip", galatLama);
  const { error } = await supabase.from("setting_umum").update({ [kolom]: null }).eq("id", 1);
  if (error) return galatDb("setting", "hapus aset slip", error);
  const pathLama = lama?.[kolom];
  if (pathLama) await supabase.storage.from(BUCKET_ASET).remove([pathLama]);
  revalidatePath("/admin/setting");
  return { ok: true, pesan: `${LABEL_ASET[jenis.data]} dihapus.` };
}
