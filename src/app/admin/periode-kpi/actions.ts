"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatPeriode } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaIdPeriode, skemaPeriode, type InputPeriode, type StatusPeriode } from "@/lib/validasi/periode";

export type HasilAksiPeriode =
  | { ok: true; pesan: string; peringatan?: string }
  | { ok: false; pesan: string; galat?: GalatField };

type InfoGalat = { code?: string; message?: string; details?: string | null };
type PeriodeRingkas = { id: string; bulan: number; tahun: number; status: StatusPeriode };

const PESAN = {
  tidakDitemukan: "Periode tidak ditemukan. Muat ulang halaman.",
  bertumpuk: "Rentang tanggal bertumpuk dengan periode lain. Satu tanggal hanya boleh masuk satu periode.",
  ganda: "Periode untuk bulan dan tahun ini sudah ada.",
  dipakai:
    "Periode ini sudah punya target atau realisasi (termasuk yang sudah dihapus), jadi tidak bisa dihapus. Ubah statusnya menjadi nonaktif atau ditutup.",
  periksaForm: "Periksa kembali isian form.",
} as const;

function gagal(pesan: string, galat?: GalatField): HasilAksiPeriode {
  return { ok: false, pesan, galat };
}

function catatGalat(langkah: string, error: InfoGalat | null) {
  console.error(`[periode] ${langkah} gagal`, {
    code: error?.code ?? "tanpa_kode",
    message: error?.message ?? null,
    details: error?.details ?? null,
  });
}

function galatDb(langkah: string, error: InfoGalat): HasilAksiPeriode {
  const teks = `${error.message ?? ""} ${error.details ?? ""}`;
  if (error.code === "23P01") return gagal(PESAN.bertumpuk, { tgl_mulai: "Bertumpuk dengan periode lain" });
  if (error.code === "23505" && teks.includes("bulan_tahun")) return gagal(PESAN.ganda, { bulan: PESAN.ganda });
  if (error.code === "23505" && teks.includes("satu_aktif")) return gagal("Periode aktif baru saja berubah. Muat ulang lalu coba lagi.");
  if (error.code === "23503") return gagal(PESAN.dipakai);
  if (error.code === "23514" && teks.includes("rentang")) {
    return gagal("Tanggal selesai harus sama atau setelah tanggal mulai.", { tgl_selesai: "Harus ≥ tanggal mulai" });
  }
  if (error.code === "P0002") return gagal(PESAN.tidakDitemukan);
  if (error.code === "42501") return gagal("Akses ditolak.");
  catatGalat(langkah, error);
  return gagal(PESAN_GALAT_SISTEM);
}

function revalidasi() {
  revalidatePath("/admin/periode-kpi");
  revalidatePath("/admin/target-kpi");
  revalidatePath("/motoris/kpi");
}

// HK otomatis: kirim hk_target_manual = false, trigger menghitung Senin–Jumat.
function kolomPeriode(d: ReturnType<typeof skemaPeriode.parse>) {
  return {
    bulan: d.bulan,
    tahun: d.tahun,
    tgl_mulai: d.tgl_mulai,
    tgl_selesai: d.tgl_selesai,
    hk_target_manual: d.hk_manual,
    ...(d.hk_manual ? { hk_target: d.hk_target } : {}),
  };
}

export async function tambahPeriode(input: InputPeriode): Promise<HasilAksiPeriode> {
  await wajibPeran("admin");
  const cek = skemaPeriode.safeParse(input);
  if (!cek.success) return gagal(PESAN.periksaForm, galatPerField(cek.error.issues));
  const d = cek.data;
  if (d.status === "ditutup") return gagal("Periode baru tidak bisa langsung ditutup.", { status: "Pilih aktif atau nonaktif" });

  const supabase = await createClient();
  const { data: baru, error } = await supabase
    .from("periode_kpi")
    .insert({ ...kolomPeriode(d), status: "nonaktif" })
    .select("id")
    .single<{ id: string }>();
  if (error || !baru) return galatDb("tambah periode", error ?? {});

  revalidasi();
  const nama = formatPeriode(d.bulan, d.tahun);
  if (d.status !== "aktif") return { ok: true, pesan: `Periode ${nama} tersimpan (nonaktif).` };

  // Langkah ke-2 terpisah: bila gagal, periode tetap tersimpan sebagai nonaktif.
  const { error: galatAktif } = await supabase.rpc("aktifkan_periode", { p_id: baru.id });
  if (galatAktif) {
    catatGalat("aktifkan periode baru", galatAktif);
    return { ok: true, pesan: `Periode ${nama} tersimpan.`, peringatan: "Periode tersimpan sebagai nonaktif; gagal dijadikan aktif. Coba Jadikan aktif dari tabel." };
  }
  return { ok: true, pesan: `Periode ${nama} tersimpan dan sekarang aktif.` };
}

export async function editPeriode(id: string, input: InputPeriode): Promise<HasilAksiPeriode> {
  await wajibPeran("admin");
  if (!skemaIdPeriode.safeParse(id).success) return gagal(PESAN.tidakDitemukan);
  const cek = skemaPeriode.safeParse(input);
  if (!cek.success) return gagal(PESAN.periksaForm, galatPerField(cek.error.issues));
  const d = cek.data;

  const supabase = await createClient();
  const { data: lama } = await supabase.from("periode_kpi").select("id, bulan, tahun, status").eq("id", id).maybeSingle<PeriodeRingkas>();
  if (!lama) return gagal(PESAN.tidakDitemukan);

  // Status aktif hanya lewat aktifkan_periode (menukar periode aktif dalam satu transaksi).
  const kolom = { ...kolomPeriode(d), ...(d.status === "aktif" ? {} : { status: d.status }) };
  const { error } = await supabase.from("periode_kpi").update(kolom).eq("id", id);
  if (error) return galatDb("edit periode", error);

  if (d.status === "aktif" && lama.status !== "aktif") {
    const { error: galatAktif } = await supabase.rpc("aktifkan_periode", { p_id: id });
    if (galatAktif) return galatDb("aktifkan periode", galatAktif);
  }

  revalidasi();
  const nama = formatPeriode(d.bulan, d.tahun);
  return {
    ok: true,
    pesan: `Periode ${nama} tersimpan.`,
    peringatan: lama.status === "aktif" && d.status !== "aktif" ? "Sekarang tidak ada periode aktif. Motoris tidak melihat target sampai ada periode yang diaktifkan." : undefined,
  };
}

export async function aktifkanPeriode(id: string): Promise<HasilAksiPeriode> {
  await wajibPeran("admin");
  if (!skemaIdPeriode.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const { data: p } = await supabase.from("periode_kpi").select("id, bulan, tahun, status").eq("id", id).maybeSingle<PeriodeRingkas>();
  if (!p) return gagal(PESAN.tidakDitemukan);
  if (p.status === "aktif") return gagal(`${formatPeriode(p.bulan, p.tahun)} sudah aktif.`);

  const { error } = await supabase.rpc("aktifkan_periode", { p_id: id });
  if (error) return galatDb("aktifkan periode", error);

  revalidasi();
  return { ok: true, pesan: `${formatPeriode(p.bulan, p.tahun)} sekarang periode aktif. Periode aktif sebelumnya dinonaktifkan.` };
}

// Hapus permanen hanya bila belum punya target/realisasi (dijaga FK restrict → 23503).
export async function hapusPeriode(id: string): Promise<HasilAksiPeriode> {
  await wajibPeran("admin");
  if (!skemaIdPeriode.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const { data: hasil, error } = await supabase.from("periode_kpi").delete().eq("id", id).select("bulan, tahun").maybeSingle<{ bulan: number; tahun: number }>();
  if (error) return galatDb("hapus periode", error);
  if (!hasil) return gagal(PESAN.tidakDitemukan);

  revalidasi();
  return { ok: true, pesan: `Periode ${formatPeriode(hasil.bulan, hasil.tahun)} dihapus.` };
}
