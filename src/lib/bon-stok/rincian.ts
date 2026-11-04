import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { BarisProdukBon } from "@/lib/validasi/bon-stok";
import type { BarisStok as BarisCetakStok, DataCetakStok } from "@/lib/validasi/laporan";

type Klien = Awaited<ReturnType<typeof createClient>>;
type Pecah = NonNullable<BarisCetakStok["bawaan_pecah"]>;

export type BarisRincian = {
  produk_id: string;
  nama: string;
  /** Nama cetak (fallback nama), untuk lembar cetak. */
  label: string;
  satuan: string;
  /** Flat total hari itu; null bila produk tidak punya flat gudang. Hanya pembanding. */
  flat_gudang: number | null;
  peringatan: string | null;
  bon_awal: number;
  penambahan: number;
  sisa_pembawaan: number;
  /** Bon awal + Penambahan = real bon motoris (Sisa Pembawaan tidak ditambahkan). */
  total_bon: number;
  /** least(greatest(Total bon − (Flat gudang − Sisa Pembawaan), 0), Total bon); produk non-flat: Flat gudang = 0; null bila produk flat belum punya flat total. */
  minta_gudang: number | null;
  /** Sisa Pembawaan > Flat gudang: input perlu diperiksa. */
  sisa_melebihi_flat: boolean;
  /** Produk rokok bersatuan bks: total bon dikonversi ke bal/slop/bks. */
  bks: boolean;
  /** null untuk produk non-bks (Gonusa). */
  pecah: Pecah | null;
};

export type JumlahRincian = {
  flat_gudang: number;
  bon_awal: number;
  penambahan: number;
  sisa_pembawaan: number;
  total_bon: number;
  minta_gudang: number;
  pecah: Pecah | null;
};

export type DataRincian = {
  rokok: BarisRincian[];
  gonusa: BarisRincian[];
  jumlah_rokok: JumlahRincian | null;
};

/**
 * Data tab Rincian Bon Stok (keputusan No. 34), dari data_cetak_stok + _pecah_bks. Pemanggil wajib sudah memanggil wajibPeran("admin").
 * Total bon = Bon awal + Penambahan; Minta ke gudang = Total bon − (Flat gudang − Sisa Pembawaan) bila positif, maksimal Total bon.
 * Produk non-flat tanpa flat total dihitung dengan Flat gudang 0 (hasilnya = Total bon); produk flat tanpa flat total tetap null.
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
        const total = b.bon_awal + b.penambahan;
        const bks = p.kategori === "rokok" && b.satuan === "bks";
        // Pakai produk.is_flat, bukan b.flat: b.flat bernilai false untuk produk flat yang hanya punya penambahan.
        const flatRumus = b.flat_total ?? (p.is_flat ? null : 0);
        const rincian: BarisRincian = {
          produk_id: p.id,
          nama: b.nama,
          label: b.label,
          satuan: b.satuan,
          flat_gudang: b.flat_total,
          peringatan: b.peringatan,
          bon_awal: b.bon_awal,
          penambahan: b.penambahan,
          sisa_pembawaan: b.sisa_pembawaan,
          total_bon: total,
          minta_gudang: flatRumus == null ? null : Math.min(Math.max(total - (flatRumus - b.sisa_pembawaan), 0), total),
          sisa_melebihi_flat: b.flat_total != null && b.sisa_pembawaan > b.flat_total,
          bks,
          pecah: bks ? await pecahBks(total, b.isi_per_bal) : null,
        };
        return { kategori: p.kategori, isi: b.isi_per_bal, rincian };
      }),
    );

    const barisBks = baris.filter((x) => x.rincian.bks);
    let jumlah_rokok: JumlahRincian | null = null;
    if (barisBks.length) {
      const jumlah = (ambil: (b: BarisRincian) => number | null) => barisBks.reduce((n, x) => n + (ambil(x.rincian) ?? 0), 0);
      const total = jumlah((b) => b.total_bon);
      const bal = jumlah((b) => b.pecah?.bal ?? null);
      const dalamBal = barisBks.reduce((n, x) => n + (x.rincian.pecah?.bal ?? 0) * (x.isi ?? 0), 0);
      const sisa = await pecahBks(total - dalamBal, null);
      jumlah_rokok = {
        flat_gudang: jumlah((b) => b.flat_gudang),
        bon_awal: jumlah((b) => b.bon_awal),
        penambahan: jumlah((b) => b.penambahan),
        sisa_pembawaan: jumlah((b) => b.sisa_pembawaan),
        total_bon: total,
        minta_gudang: jumlah((b) => b.minta_gudang),
        pecah: sisa && { ...sisa, bal },
      };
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
