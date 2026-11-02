"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  LABEL_PERAN,
  skemaGonusa,
  skemaGonusaBaru,
  skemaIdProduk,
  skemaKoreksiHarga,
  skemaRokok,
  skemaRokokBaru,
  skemaUbahHarga,
  type BarisRiwayatHarga,
  type InputGonusa,
  type InputKoreksiHarga,
  type InputRokok,
  type InputUbahHarga,
  type KategoriProduk,
  type PeranKpi,
} from "@/lib/validasi/produk";

export type HasilAksiProduk =
  | { ok: true; pesan: string; peringatan?: string }
  | { ok: false; pesan: string; galat?: GalatField };

export type HasilRiwayatHarga = { ok: true; data: BarisRiwayatHarga[] } | { ok: false; pesan: string };

const PATH: Record<KategoriProduk, string> = { rokok: "/admin/produk-rokok", gonusa: "/admin/produk-gonusa" };

const PESAN = {
  tidakDitemukan: "Produk tidak ditemukan. Muat ulang halaman.",
  kodeDipakai: "Kode produk sudah dipakai.",
  tanggalDipakai: "Produk ini sudah punya harga dengan tanggal berlaku itu. Pilih tanggal lain atau koreksi baris tersebut di riwayat harga.",
  periksaForm: "Periksa kembali isian form.",
} as const;

type ClientSesi = Awaited<ReturnType<typeof createClient>>;
type InfoGalat = { code?: string; message?: string; details?: string | null };
type ProdukRingkas = { id: string; nama: string; kategori: KategoriProduk; peran_kpi: PeranKpi | null; is_active: boolean };

function gagal(pesan: string, galat?: GalatField): HasilAksiProduk {
  return { ok: false, pesan, galat };
}

// Hanya kode, pesan, dan detail galat yang dicatat.
function catatGalat(langkah: string, error: InfoGalat | null) {
  console.error(`[produk] ${langkah} gagal`, {
    code: error?.code ?? "tanpa_kode",
    message: error?.message ?? null,
    details: error?.details ?? null,
  });
}

// Terjemahkan galat Postgres yang bisa diperbaiki admin; selain itu pesan umum.
function galatDb(langkah: string, error: InfoGalat): HasilAksiProduk {
  const teks = `${error.message ?? ""} ${error.details ?? ""}`;
  if (error.code === "23505" && teks.includes("kode")) return gagal(PESAN.kodeDipakai, { kode: PESAN.kodeDipakai });
  if (error.code === "23505" && teks.includes("berlaku_mulai")) {
    return gagal(PESAN.tanggalDipakai, { berlaku_mulai: "Tanggal ini sudah punya harga" });
  }
  if (error.code === "23514" && teks.includes("harga")) return gagal("Harga harus lebih dari 0.", { harga: "Harga harus lebih dari 0" });
  if (error.code === "22023") return gagal("Alasan koreksi wajib diisi.", { alasan: "Alasan koreksi wajib diisi" });
  if (error.code === "P0002") return gagal(error.message ?? PESAN.tidakDitemukan);
  if (error.code === "42501") return gagal("Akses ditolak.");
  catatGalat(langkah, error);
  return gagal(PESAN_GALAT_SISTEM);
}

async function ambilProduk(supabase: ClientSesi, id: string): Promise<ProdukRingkas | null> {
  const { data, error } = await supabase
    .from("produk")
    .select("id, nama, kategori, peran_kpi, is_active")
    .eq("id", id)
    .maybeSingle<ProdukRingkas>();
  if (error) catatGalat("ambil produk", error);
  return data;
}

// Peringatan (bukan blokir): KPI EC GDP / Kopi bernilai 0 bila tidak ada produk aktif dengan perannya.
async function cekPeranKosong(supabase: ClientSesi, peran: PeranKpi | null): Promise<string | undefined> {
  if (!peran) return undefined;
  const { count, error } = await supabase
    .from("produk")
    .select("id", { count: "exact", head: true })
    .eq("peran_kpi", peran)
    .eq("is_active", true);
  if (error) {
    catatGalat("cek peran KPI", error);
    return undefined;
  }
  if (count) return undefined;
  return `Tidak ada lagi produk aktif yang dihitung sebagai ${LABEL_PERAN[peran]}. KPI ${LABEL_PERAN[peran]} akan bernilai 0.`;
}

function validasi<T>(hasil: { success: true; data: T } | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } }) {
  if (!hasil.success) return { galat: gagal(PESAN.periksaForm, galatPerField(hasil.error.issues)) };
  return { data: hasil.data };
}

// ---------- 1. Tambah ----------
// Produk + harga awal lewat public.tambah_produk (satu transaksi): harga gagal → produk batal.
export async function tambahProdukRokok(input: InputRokok): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  const { data, galat } = validasi(skemaRokokBaru.safeParse(input));
  if (!data) return galat;

  const supabase = await createClient();
  const { data: produk, error } = await supabase
    .rpc("tambah_produk", {
      p_kategori: "rokok",
      p_kode: data.kode,
      p_nama: data.nama,
      p_nama_cetak: data.nama_cetak,
      p_sub_kategori: null,
      p_satuan: "bks",
      p_isi_per_bal: data.isi_per_bal,
      p_is_flat: data.is_flat,
      p_flat_per_motoris: data.flat_per_motoris,
      p_peran_kpi: data.gdp ? "gdp" : null,
      p_urutan: data.urutan,
      p_harga: data.harga,
      p_berlaku_mulai: data.berlaku_mulai,
      p_prioritas: data.prioritas,
      p_flat_total_gudang: data.flat_total_gudang,
    })
    .single<{ kode: string }>();
  if (error || !produk) return galatDb("tambah rokok", error ?? {});

  revalidatePath(PATH.rokok);
  return { ok: true, pesan: `Produk ${data.nama} (${produk.kode}) berhasil ditambahkan.` };
}

export async function tambahProdukGonusa(input: InputGonusa): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  const { data, galat } = validasi(skemaGonusaBaru.safeParse(input));
  if (!data) return galat;

  const supabase = await createClient();
  const { data: produk, error } = await supabase
    .rpc("tambah_produk", {
      p_kategori: "gonusa",
      p_kode: null,
      p_nama: data.nama,
      p_nama_cetak: null,
      p_sub_kategori: data.sub_kategori,
      p_satuan: data.satuan,
      p_isi_per_bal: null,
      p_is_flat: false,
      p_flat_per_motoris: null,
      p_peran_kpi: data.kopi ? "kopi" : null,
      p_urutan: data.urutan,
      p_harga: data.harga,
      p_berlaku_mulai: data.berlaku_mulai,
    })
    .single<{ kode: string }>();
  if (error || !produk) return galatDb("tambah gonusa", error ?? {});

  revalidatePath(PATH.gonusa);
  return { ok: true, pesan: `Produk ${data.nama} (${produk.kode}) berhasil ditambahkan.` };
}

// ---------- 2. Edit ----------
async function simpanEdit(
  id: string,
  kategori: KategoriProduk,
  kolom: Record<string, unknown>,
  peranBaru: PeranKpi | null,
  nama: string,
): Promise<HasilAksiProduk> {
  const supabase = await createClient();
  const lama = await ambilProduk(supabase, id);
  if (!lama || lama.kategori !== kategori) return gagal(PESAN.tidakDitemukan);

  const { data: hasil, error } = await supabase
    .from("produk")
    .update(kolom)
    .eq("id", id)
    .eq("kategori", kategori)
    .select("id")
    .maybeSingle();
  if (error) return galatDb(`edit ${kategori}`, error);
  if (!hasil) return gagal(PESAN.tidakDitemukan);

  revalidatePath(PATH[kategori]);
  const peringatan = lama.peran_kpi && lama.peran_kpi !== peranBaru ? await cekPeranKosong(supabase, lama.peran_kpi) : undefined;
  return { ok: true, pesan: `Produk ${nama} berhasil disimpan.`, peringatan };
}

export async function editProdukRokok(id: string, input: InputRokok): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  if (!skemaIdProduk.safeParse(id).success) return gagal(PESAN.tidakDitemukan);
  const { data, galat } = validasi(skemaRokok.safeParse(input));
  if (!data) return galat;

  const peran = data.gdp ? "gdp" : null;
  return simpanEdit(
    id,
    "rokok",
    {
      // Kode kosong saat edit = kode lama dipertahankan.
      ...(data.kode ? { kode: data.kode } : {}),
      nama: data.nama,
      nama_cetak: data.nama_cetak,
      isi_per_bal: data.isi_per_bal,
      is_flat: data.is_flat,
      flat_per_motoris: data.flat_per_motoris,
      flat_total_gudang: data.flat_total_gudang,
      peran_kpi: peran,
      prioritas: data.prioritas,
      urutan: data.urutan,
    },
    peran,
    data.nama,
  );
}

export async function editProdukGonusa(id: string, input: InputGonusa): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  if (!skemaIdProduk.safeParse(id).success) return gagal(PESAN.tidakDitemukan);
  const { data, galat } = validasi(skemaGonusa.safeParse(input));
  if (!data) return galat;

  const peran = data.kopi ? "kopi" : null;
  return simpanEdit(
    id,
    "gonusa",
    { nama: data.nama, sub_kategori: data.sub_kategori, satuan: data.satuan, peran_kpi: peran, urutan: data.urutan },
    peran,
    data.nama,
  );
}

// ---------- 3. Harga ----------
// Ubah harga = baris baru; harga lama tidak disentuh.
export async function ubahHargaProduk(input: InputUbahHarga): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  const { data, galat } = validasi(skemaUbahHarga.safeParse(input));
  if (!data) return galat;

  const supabase = await createClient();
  const produk = await ambilProduk(supabase, data.produk_id);
  if (!produk) return gagal(PESAN.tidakDitemukan);

  const { error } = await supabase
    .from("produk_harga")
    .insert({ produk_id: data.produk_id, harga: data.harga, berlaku_mulai: data.berlaku_mulai });
  if (error) return galatDb("ubah harga", error);

  revalidatePath(PATH[produk.kategori]);
  return { ok: true, pesan: `Harga ${produk.nama} baru tersimpan.` };
}

export async function ambilRiwayatHarga(produkId: string): Promise<HasilRiwayatHarga> {
  await wajibPeran("admin");
  if (!skemaIdProduk.safeParse(produkId).success) return { ok: false, pesan: PESAN.tidakDitemukan };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produk_harga")
    .select("id, harga, berlaku_mulai, dibuat_pada, pembuat:profiles!produk_harga_dibuat_oleh_fkey(nama)")
    .eq("produk_id", produkId)
    .order("berlaku_mulai", { ascending: false })
    .returns<{ id: string; harga: number; berlaku_mulai: string; dibuat_pada: string; pembuat: { nama: string } | null }[]>();
  if (error) {
    catatGalat("riwayat harga", error);
    return { ok: false, pesan: "Riwayat harga gagal dimuat." };
  }
  return { ok: true, data: data.map((r) => ({ ...r, pembuat: r.pembuat?.nama ?? null })) };
}

// Koreksi salah ketik satu baris riwayat; alasan masuk audit_log lewat public.koreksi_harga_produk.
export async function koreksiHargaProduk(input: InputKoreksiHarga): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  const { data, galat } = validasi(skemaKoreksiHarga.safeParse(input));
  if (!data) return galat;

  const supabase = await createClient();
  const { error } = await supabase.rpc("koreksi_harga_produk", {
    p_harga_id: data.harga_id,
    p_harga: data.harga,
    p_berlaku_mulai: data.berlaku_mulai,
    p_alasan: data.alasan,
  });
  if (error) return galatDb("koreksi harga", error);

  revalidatePath(PATH.rokok);
  revalidatePath(PATH.gonusa);
  return { ok: true, pesan: "Koreksi harga tersimpan dan tercatat di audit log." };
}

// ---------- 4. Status ----------
export async function ubahStatusProduk(id: string, aktif: boolean): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  if (!skemaIdProduk.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const produk = await ambilProduk(supabase, id);
  if (!produk) return gagal(PESAN.tidakDitemukan);
  if (produk.is_active === aktif) return gagal(`${produk.nama} sudah ${aktif ? "aktif" : "nonaktif"}.`);

  const { error } = await supabase.from("produk").update({ is_active: aktif }).eq("id", id);
  if (error) return galatDb("ubah status", error);

  revalidatePath(PATH[produk.kategori]);
  return aktif
    ? { ok: true, pesan: `${produk.nama} aktif kembali.` }
    : {
        ok: true,
        pesan: `${produk.nama} dinonaktifkan. Produk tidak muncul lagi di form rekap dan bon; data lama tetap utuh.`,
        peringatan: await cekPeranKosong(supabase, produk.peran_kpi),
      };
}

// ---------- 5. Hapus ----------
// public.hapus_produk: hapus permanen bila belum pernah dipakai, selain itu dinonaktifkan.
export async function hapusProduk(id: string): Promise<HasilAksiProduk> {
  await wajibPeran("admin");
  if (!skemaIdProduk.safeParse(id).success) return gagal(PESAN.tidakDitemukan);

  const supabase = await createClient();
  const produk = await ambilProduk(supabase, id);
  if (!produk) return gagal(PESAN.tidakDitemukan);

  const { data: hasil, error } = await supabase.rpc("hapus_produk", { p_produk_id: id });
  if (error) return galatDb("hapus produk", error);

  revalidatePath(PATH[produk.kategori]);
  const peringatan = await cekPeranKosong(supabase, produk.peran_kpi);
  return hasil === "dihapus"
    ? { ok: true, pesan: `${produk.nama} dihapus permanen beserta riwayat harganya.`, peringatan }
    : {
        ok: true,
        pesan: `${produk.nama} sudah pernah dipakai di rekap/bon, jadi tidak dihapus melainkan dinonaktifkan. Data lama tetap utuh.`,
        peringatan,
      };
}
