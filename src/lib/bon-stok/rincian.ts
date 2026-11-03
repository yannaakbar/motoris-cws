import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { BarisProdukBon } from "@/lib/validasi/bon-stok";
import type { BarisStok as BarisCetakStok, DataCetakStok } from "@/lib/validasi/laporan";

type Klien = Awaited<ReturnType<typeof createClient>>;
type Pecah = NonNullable<BarisCetakStok["bawaan_pecah"]>;

export type BarisRincian = {
  produk_id: string;
  nama: string;
  satuan: string;
  flat_gudang: number;
  /** Produk non-flat: kolom Flat gudang berisi Σ bon awal. */
  label_bon_awal: boolean;
  peringatan: string | null;
  penambahan: number;
  total: number;
  /** null untuk produk non-bks (Gonusa). */
  pecah: Pecah | null;
};

export type DataRincian = {
  rokok: BarisRincian[];
  gonusa: BarisRincian[];
  jumlah_rokok: { total: number; pecah: Pecah } | null;
};

/**
 * Data tab Rincian Bon Stok, dari data_cetak_stok + _pecah_bks. Pemanggil wajib sudah memanggil wajibPeran("admin").
 * Jumlah rokok: bal = Σ bal per produk (isi per bal bisa berbeda); sisa bks gabungan dipecah ke slop/bks.
 * `produk` sudah terurut (urutkanProduk). Mengembalikan null bila gagal.
 */
export async function muatRincianBon(supabase: Klien, tanggal: string, produk: Pick<BarisProdukBon, "id" | "kategori" | "is_flat">[]): Promise<DataRincian | null> {
  const { data, error } = await supabase.rpc("data_cetak_stok", { p_tanggal: tanggal });
  if (error) return null;
  const d = data as DataCetakStok;
  const petaCetak = new Map([...d.rokok, ...d.gonusa, ...d.tanpa_bon_awal].map((b) => [b.produk_id, b]));

  async function pecahBks(qty: number, isi: number | null): Promise<Pecah | null> {
    const { data: hasil, error: galat } = await supabase.rpc("_pecah_bks", { p_qty: qty, p_isi_per_bal: isi });
    if (galat) throw galat;
    return hasil as Pecah | null;
  }

  const daftar = produk.flatMap((p) => {
    const b = petaCetak.get(p.id);
    return b ? [{ p, b }] : [];
  });

  try {
    const baris = await Promise.all(
      daftar.map(async ({ p, b }) => {
        const labelBonAwal = !p.is_flat && b.flat_total == null;
        // Flat dengan bon awal tanpa flat total: stok_awal = qty per motoris × jumlah motoris.
        const flatGudang = b.flat_total ?? (b.flat ? b.stok_awal : b.bon_awal);
        const total = flatGudang + b.penambahan;
        const bks = p.kategori === "rokok" && b.satuan === "bks";
        const rincian: BarisRincian = {
          produk_id: p.id,
          nama: b.nama,
          satuan: b.satuan,
          flat_gudang: flatGudang,
          label_bon_awal: labelBonAwal,
          peringatan: b.peringatan,
          penambahan: b.penambahan,
          total,
          pecah: bks ? await pecahBks(total, b.isi_per_bal) : null,
        };
        return { kategori: p.kategori, isi: b.isi_per_bal, rincian };
      }),
    );

    const barisBks = baris.filter((x) => x.rincian.pecah);
    let jumlah_rokok: DataRincian["jumlah_rokok"] = null;
    if (barisBks.length) {
      const total = barisBks.reduce((n, x) => n + x.rincian.total, 0);
      const bal = barisBks.reduce((n, x) => n + (x.rincian.pecah?.bal ?? 0), 0);
      const dalamBal = barisBks.reduce((n, x) => n + (x.rincian.pecah?.bal ?? 0) * (x.isi ?? 0), 0);
      const sisa = await pecahBks(total - dalamBal, null);
      jumlah_rokok = sisa && { total, pecah: { ...sisa, bal } };
    }

    return {
      rokok: baris.filter((x) => x.kategori === "rokok").map((x) => x.rincian),
      gonusa: baris.filter((x) => x.kategori === "gonusa").map((x) => x.rincian),
      jumlah_rokok,
    };
  } catch {
    return null;
  }
}
