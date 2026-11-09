import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { BarisStok, DataCetakStok } from "@/lib/validasi/laporan";

type Klien = Awaited<ReturnType<typeof createClient>>;

/**
 * Baris Cetak Stok yang sudah dikelompokkan untuk tampilan (layar & cetak).
 * Angka tiap baris tetap dari `data_cetak_stok` (keputusan No. 33 & 35) — hanya pengelompokannya:
 * - rokok: produk kategori rokok bagian utama (punya bon awal / flat total);
 * - penambahan: produk kategori rokok yang hanya dari penambahan (PENAMBAHAN NON FLAT);
 * - gonusa: SEMUA produk kategori gonusa (dengan atau tanpa bon awal), urut produk.urutan lalu nama.
 */
export type KelompokCetakStok = { rokok: BarisStok[]; penambahan: BarisStok[]; gonusa: BarisStok[] };
export type CetakStok = { data: DataCetakStok; kelompok: KelompokCetakStok };

export async function muatCetakStok(supabase: Klien, tanggal: string): Promise<{ hasil: CetakStok | null; error: { message: string } | null }> {
  const { data, error } = await supabase.rpc("data_cetak_stok", { p_tanggal: tanggal });
  if (error) return { hasil: null, error };
  const d = data as DataCetakStok;
  const semua = [...d.rokok, ...d.gonusa, ...d.tanpa_bon_awal];

  // Kelompok berdasarkan produk.kategori (dibaca SQL lewat id produk), bukan nama.
  const gonusa = semua.filter((b) => b.kategori === "gonusa");
  let urutan = new Map<string, number>();
  if (gonusa.length > 1) {
    const r = await supabase
      .from("produk")
      .select("id, urutan")
      .in(
        "id",
        gonusa.map((b) => b.produk_id),
      )
      .returns<{ id: string; urutan: number }[]>();
    if (r.error) return { hasil: null, error: r.error };
    urutan = new Map(r.data.map((p) => [p.id, p.urutan]));
  }
  // Sama dengan urutan SQL di dalam satu bagian: produk.urutan, lalu nama.
  gonusa.sort((a, b) => (urutan.get(a.produk_id) ?? 0) - (urutan.get(b.produk_id) ?? 0) || a.nama.localeCompare(b.nama, "id"));

  return {
    hasil: {
      data: d,
      kelompok: {
        rokok: semua.filter((b) => b.kategori === "rokok" && b.bagian !== "tanpa_bon_awal"),
        penambahan: semua.filter((b) => b.kategori === "rokok" && b.bagian === "tanpa_bon_awal"),
        gonusa,
      },
    },
    error: null,
  };
}
