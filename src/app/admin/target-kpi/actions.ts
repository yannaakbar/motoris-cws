"use server";

import { revalidatePath } from "next/cache";
import { PESAN_GALAT_SISTEM } from "@/lib/auth/konstanta";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import type { StatusPeriode } from "@/lib/validasi/periode";
import {
  KODE_KPI,
  KOLOM_TARGET,
  periksaNilai,
  samaNilai,
  skemaHapusTarget,
  skemaPratinjauImport,
  skemaSalinTarget,
  skemaSimpanTarget,
  teksKeAngka,
  type BarisPratinjau,
  type BarisTarget,
  type BarisTargetKirim,
  type InputSalinTarget,
  type InputSimpanTarget,
  type NilaiTarget,
} from "@/lib/validasi/target";

export type HasilAksiTarget = { ok: true; pesan: string } | { ok: false; pesan: string; perluAlasan?: boolean };
export type HasilPratinjau = { ok: true; baris: BarisPratinjau[] } | { ok: false; pesan: string };

type ClientSesi = Awaited<ReturnType<typeof createClient>>;
type InfoGalat = { code?: string; message?: string; details?: string | null };
type PeriodeRingkas = { id: string; status: StatusPeriode; hk_target: number };
type Profil = { id: string; id_karyawan: string | null; nama: string; role: string; status: string };
type HasilRpc = { ditambah: number; diubah: number; dilewati: number };

const PESAN = {
  periodeTidakAda: "Periode tidak ditemukan. Muat ulang halaman.",
  periodeDitutup: "Periode sudah ditutup; target hanya bisa dilihat.",
  perluAlasan: "Ada target lama yang berubah. Isi alasan perubahan.",
} as const;

function gagal(pesan: string, perluAlasan?: boolean): HasilAksiTarget & { ok: false } {
  return { ok: false, pesan, perluAlasan };
}

function catatGalat(langkah: string, error: InfoGalat | null) {
  console.error(`[target] ${langkah} gagal`, {
    code: error?.code ?? "tanpa_kode",
    message: error?.message ?? null,
    details: error?.details ?? null,
  });
}

function galatDb(langkah: string, error: InfoGalat): HasilAksiTarget & { ok: false } {
  if (error.code === "22023") return gagal(error.message ?? PESAN.perluAlasan, true);
  // Pesan P0001/P0002 ditulis ramah di fungsi Postgres (mis. "Karyawan KRY004 bukan motoris aktif").
  if (error.code === "P0001" || error.code === "P0002") return gagal(error.message ?? PESAN_GALAT_SISTEM);
  if (error.code === "23514" || error.code === "22P02") return gagal("Ada nilai target yang tidak valid (negatif atau bukan bilangan bulat). Periksa kembali.");
  if (error.code === "23505") return gagal("Target baru saja diubah dari tempat lain. Muat ulang lalu coba lagi.");
  if (error.code === "42501") return gagal("Akses ditolak.");
  catatGalat(langkah, error);
  return gagal(PESAN_GALAT_SISTEM);
}

function revalidasi() {
  revalidatePath("/admin/target-kpi");
  revalidatePath("/admin/periode-kpi");
  revalidatePath("/motoris/kpi");
}

function ringkasHasil(h: HasilRpc): string {
  const bagian = [`${h.ditambah} ditambah`, `${h.diubah} diubah`];
  if (h.dilewati) bagian.push(`${h.dilewati} dilewati`);
  return `Target tersimpan: ${bagian.join(", ")}.`;
}

async function ambilPeriode(supabase: ClientSesi, id: string): Promise<PeriodeRingkas | null> {
  const { data, error } = await supabase.from("periode_kpi").select("id, status, hk_target").eq("id", id).maybeSingle<PeriodeRingkas>();
  if (error) catatGalat("ambil periode", error);
  return data;
}

async function ambilTarget(supabase: ClientSesi, periodeId: string): Promise<Map<string, BarisTarget> | null> {
  const { data, error } = await supabase
    .from("target_kpi")
    .select(KOLOM_TARGET)
    .eq("periode_id", periodeId)
    .is("dihapus_pada", null)
    .returns<BarisTarget[]>();
  if (error) {
    catatGalat("ambil target", error);
    return null;
  }
  return new Map(data.map((t) => [t.karyawan_id, t]));
}

function nilaiDari(t: NilaiTarget): NilaiTarget {
  return Object.fromEntries(KODE_KPI.map((k) => [k, Number(t[k])])) as NilaiTarget;
}

async function jalankanSimpan(
  supabase: ClientSesi,
  periodeId: string,
  baris: BarisTargetKirim[],
  alasan: string | null,
  timpa: boolean,
): Promise<HasilAksiTarget> {
  // Fungsi mengembalikan jsonb skalar {ditambah, diubah, dilewati}.
  const { data, error } = await supabase.rpc("simpan_target_massal", {
    p_periode_id: periodeId,
    p_data: baris,
    p_alasan: alasan,
    p_timpa: timpa,
  });
  if (error || !data) return galatDb("simpan target", error ?? {});
  revalidasi();
  return { ok: true, pesan: ringkasHasil(data as HasilRpc) };
}

// ---------- 1. Simpan dari tabel / import ----------
export async function simpanTarget(input: InputSimpanTarget): Promise<HasilAksiTarget> {
  await wajibPeran("admin");
  const cek = skemaSimpanTarget.safeParse(input);
  if (!cek.success) return gagal(cek.error.issues[0]?.message ?? "Periksa kembali isian target.");
  const { periode_id, baris, alasan } = cek.data;

  const supabase = await createClient();
  const periode = await ambilPeriode(supabase, periode_id);
  if (!periode) return gagal(PESAN.periodeTidakAda);
  if (periode.status === "ditutup") return gagal(PESAN.periodeDitutup);

  return jalankanSimpan(supabase, periode_id, baris, alasan, true);
}

// ---------- 2. Salin dari periode lain ----------
// HK disetel = HK target periode tujuan; KPI lain disalin apa adanya. Karyawan nonaktif dilewati.
async function susunSalin(supabase: ClientSesi, sumberId: string, tujuan: PeriodeRingkas): Promise<BarisPratinjau[] | null> {
  const [sumber, ada] = await Promise.all([ambilTarget(supabase, sumberId), ambilTarget(supabase, tujuan.id)]);
  if (!sumber || !ada) return null;

  const ids = [...sumber.keys()];
  const { data: profil, error } = ids.length
    ? await supabase.from("profiles").select("id, id_karyawan, nama, role, status").in("id", ids).returns<Profil[]>()
    : { data: [] as Profil[], error: null };
  if (error) {
    catatGalat("ambil profil salin", error);
    return null;
  }
  const peta = new Map(profil.map((p) => [p.id, p]));

  return [...sumber.values()]
    .map((t): BarisPratinjau => {
      const p = peta.get(t.karyawan_id);
      const nilai = { ...nilaiDari(t), hk: tujuan.hk_target };
      const dasar = { kunci: t.karyawan_id, id_karyawan: p?.id_karyawan ?? "—", nama: p?.nama ?? null, karyawan_id: t.karyawan_id, nilai };
      if (!p || p.role !== "motoris" || p.status !== "aktif") return { ...dasar, status: "dilewati", keterangan: "Karyawan nonaktif" };
      const lama = ada.get(t.karyawan_id);
      if (!lama) return { ...dasar, status: "baru" };
      return { ...dasar, status: samaNilai(nilaiDari(lama), nilai) ? "sama" : "ubah" };
    })
    .sort((a, b) => (a.nama ?? "").localeCompare(b.nama ?? "", "id"));
}

export async function pratinjauSalin(sumberId: string, tujuanId: string): Promise<HasilPratinjau> {
  await wajibPeran("admin");
  const cek = skemaSalinTarget.safeParse({ sumber_id: sumberId, tujuan_id: tujuanId, mode: "lewati" });
  if (!cek.success) return { ok: false, pesan: cek.error.issues[0]?.message ?? PESAN.periodeTidakAda };

  const supabase = await createClient();
  const tujuan = await ambilPeriode(supabase, tujuanId);
  if (!tujuan) return { ok: false, pesan: PESAN.periodeTidakAda };
  const baris = await susunSalin(supabase, sumberId, tujuan);
  if (!baris) return { ok: false, pesan: "Pratinjau gagal dimuat. Coba lagi." };
  return { ok: true, baris };
}

export async function salinTarget(input: InputSalinTarget): Promise<HasilAksiTarget> {
  await wajibPeran("admin");
  const cek = skemaSalinTarget.safeParse(input);
  if (!cek.success) return gagal(cek.error.issues[0]?.message ?? "Periksa kembali pilihan salin.");
  const { sumber_id, tujuan_id, mode, alasan } = cek.data;

  const supabase = await createClient();
  const tujuan = await ambilPeriode(supabase, tujuan_id);
  if (!tujuan) return gagal(PESAN.periodeTidakAda);
  if (tujuan.status === "ditutup") return gagal(PESAN.periodeDitutup);

  const susunan = await susunSalin(supabase, sumber_id, tujuan);
  if (!susunan) return gagal(PESAN_GALAT_SISTEM);
  const dikirim = susunan.filter((b) => b.status === "baru" || (mode === "timpa" && b.status === "ubah"));
  if (!dikirim.length) return gagal("Tidak ada target yang perlu disalin.");
  if (mode === "timpa" && dikirim.some((b) => b.status === "ubah") && !alasan) return gagal(PESAN.perluAlasan, true);

  return jalankanSimpan(
    supabase,
    tujuan_id,
    dikirim.map((b) => ({ karyawan_id: b.karyawan_id as string, ...(b.nilai as NilaiTarget) })),
    alasan,
    mode === "timpa",
  );
}

// ---------- 3. Import CSV ----------
// Dicocokkan lewat id_karyawan (bukan nama). Kolom kosong = 0, HK kosong = HK target periode.
export async function pratinjauImport(input: unknown): Promise<HasilPratinjau> {
  await wajibPeran("admin");
  const cek = skemaPratinjauImport.safeParse(input);
  if (!cek.success) return { ok: false, pesan: cek.error.issues[0]?.message ?? "Isi file CSV tidak valid." };
  const { periode_id, baris } = cek.data;

  const supabase = await createClient();
  const periode = await ambilPeriode(supabase, periode_id);
  if (!periode) return { ok: false, pesan: PESAN.periodeTidakAda };
  const ada = await ambilTarget(supabase, periode_id);
  if (!ada) return { ok: false, pesan: "Pratinjau gagal dimuat. Coba lagi." };

  const kodeUnik = [...new Set(baris.map((b) => b.id_karyawan.trim().toUpperCase()).filter(Boolean))];
  const { data: profil, error } = kodeUnik.length
    ? await supabase.from("profiles").select("id, id_karyawan, nama, role, status").in("id_karyawan", kodeUnik).returns<Profil[]>()
    : { data: [] as Profil[], error: null };
  if (error) {
    catatGalat("ambil profil import", error);
    return { ok: false, pesan: "Pratinjau gagal dimuat. Coba lagi." };
  }
  const peta = new Map(profil.map((p) => [(p.id_karyawan ?? "").toUpperCase(), p]));
  const jumlahKode = new Map<string, number>();
  for (const k of baris.map((b) => b.id_karyawan.trim().toUpperCase())) jumlahKode.set(k, (jumlahKode.get(k) ?? 0) + 1);

  const hasil = baris.map((b): BarisPratinjau => {
    const kode = b.id_karyawan.trim().toUpperCase();
    const p = peta.get(kode);
    const dasar = { kunci: `baris-${b.baris_ke}`, baris_ke: b.baris_ke, id_karyawan: kode || "—", nama: p?.nama ?? null, karyawan_id: p?.id ?? null };

    const galat: string[] = [];
    if (!kode) galat.push("id_karyawan kosong");
    else if (!p) galat.push("ID karyawan tidak dikenal");
    else if (p.role !== "motoris") galat.push("Bukan motoris");
    else if (p.status !== "aktif") galat.push("Karyawan nonaktif");
    if (kode && (jumlahKode.get(kode) ?? 0) > 1) galat.push("ID muncul lebih dari sekali di file");

    const nilai = {} as NilaiTarget;
    for (const k of KODE_KPI) {
      const angka = teksKeAngka(b.nilai[k]);
      const v = angka ?? (k === "hk" ? periode.hk_target : 0);
      const pesan = periksaNilai(k, v);
      if (pesan) galat.push(pesan);
      nilai[k] = v;
    }

    if (galat.length) return { ...dasar, nilai: null, status: "gagal", keterangan: galat.join("; ") };
    const lama = ada.get(p!.id);
    if (!lama) return { ...dasar, nilai, status: "baru" };
    return { ...dasar, nilai, status: samaNilai(nilaiDari(lama), nilai) ? "sama" : "ubah" };
  });

  return { ok: true, baris: hasil };
}

// ---------- 4. Hapus (soft delete) ----------
export async function hapusTarget(id: string, alasan: string): Promise<HasilAksiTarget> {
  await wajibPeran("admin");
  const cek = skemaHapusTarget.safeParse({ id, alasan });
  if (!cek.success) return gagal(cek.error.issues[0]?.message ?? "Alasan wajib diisi.", true);

  const supabase = await createClient();
  const { error } = await supabase.rpc("hapus_target", { p_id: cek.data.id, p_alasan: cek.data.alasan });
  if (error) return galatDb("hapus target", error);

  revalidasi();
  return { ok: true, pesan: "Target dihapus dan tercatat di audit log." };
}
