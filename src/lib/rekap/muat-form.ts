import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { DataRekap, Prioritas, ProdukRekap } from "@/lib/validasi/rekap";

type ClientSesi = Awaited<ReturnType<typeof createClient>>;

export type ProdukNplus = { id: string; nama: string; tersedia: number };

export type FormRekapAwal = {
  rekapId: string | null;
  awal: DataRekap | null;
  produk: ProdukRekap[];
  nplus: ProdukNplus | null;
};

type BarisRekap = {
  id: string;
  call: number;
  ec_p1: number;
  ec_p2: number;
  tunai_gonusa: number;
  nplus: number;
  nplus_produk_id: string | null;
  transfer: number;
  biaya: number;
  rekap_harian_item: { produk_id: string; ec: number; qty: number }[];
};

type BarisProduk = {
  id: string;
  kode: string;
  nama: string;
  kategori: "rokok" | "gonusa";
  satuan: string;
  prioritas: Prioritas | null;
  urutan: number;
};

/**
 * Data form rekap untuk (karyawan, tanggal): produk yang punya stok atau sudah ada di rekap,
 * rekap yang sudah tersimpan, dan produk N+ (salinan di rekap, atau setting bila rekap belum ada).
 * Query memakai sesi user: motoris hanya bisa memuat datanya sendiri (RLS).
 */
export async function muatFormRekap(supabase: ClientSesi, karyawanId: string, tanggal: string): Promise<FormRekapAwal | null> {
  const [stok, rekap, setting] = await Promise.all([
    supabase.from("v_stok_harian").select("produk_id, sisa").eq("karyawan_id", karyawanId).eq("tanggal", tanggal).returns<{ produk_id: string; sisa: number }[]>(),
    supabase
      .from("rekap_harian")
      .select("id, call, ec_p1, ec_p2, tunai_gonusa, nplus, nplus_produk_id, transfer, biaya, rekap_harian_item(produk_id, ec, qty)")
      .eq("karyawan_id", karyawanId)
      .eq("tanggal", tanggal)
      .is("dihapus_pada", null)
      .maybeSingle<BarisRekap>(),
    supabase.from("setting_umum").select("produk_nplus_id").eq("id", 1).maybeSingle<{ produk_nplus_id: string | null }>(),
  ]);
  if (stok.error || rekap.error || setting.error) return null;

  const r = rekap.data;
  const nplusId = r?.nplus_produk_id ?? setting.data?.produk_nplus_id ?? null;
  const qtyLama = new Map((r?.rekap_harian_item ?? []).map((i) => [i.produk_id, i.qty]));
  const sisa = new Map(stok.data.map((s) => [s.produk_id, s.sisa]));
  const ids = [...new Set([...sisa.keys(), ...qtyLama.keys(), ...(nplusId ? [nplusId] : [])])];

  const [produk, harga] = ids.length
    ? await Promise.all([
        supabase.from("produk").select("id, kode, nama, kategori, satuan, prioritas, urutan").in("id", ids).returns<BarisProduk[]>(),
        supabase
          .from("produk_harga")
          .select("produk_id, harga, berlaku_mulai")
          .in("produk_id", ids)
          .lte("berlaku_mulai", tanggal)
          .order("berlaku_mulai", { ascending: false })
          .returns<{ produk_id: string; harga: number; berlaku_mulai: string }[]>(),
      ])
    : [{ data: [] as BarisProduk[], error: null }, { data: [], error: null }];
  if (produk.error || harga.error) return null;

  // Baris pertama per produk = harga terbaru yang berlaku pada tanggal rekap.
  const hargaPada = new Map<string, number>();
  for (const h of harga.data) if (!hargaPada.has(h.produk_id)) hargaPada.set(h.produk_id, Number(h.harga));

  const nplusLama = r && r.nplus_produk_id ? r.nplus : 0;
  const tersedia = (id: string) => (sisa.get(id) ?? 0) + (qtyLama.get(id) ?? 0) + (id === r?.nplus_produk_id ? nplusLama : 0);

  const bobot = { rokok: 0, gonusa: 1 } as const;
  const daftar: ProdukRekap[] = produk.data
    .filter((p) => sisa.has(p.id) || qtyLama.has(p.id))
    .sort((a, b) => bobot[a.kategori] - bobot[b.kategori] || a.urutan - b.urutan || a.nama.localeCompare(b.nama))
    .map((p) => ({ ...p, harga: hargaPada.get(p.id) ?? null, tersedia: tersedia(p.id) }));

  const pNplus = nplusId ? produk.data.find((p) => p.id === nplusId) : undefined;

  return {
    rekapId: r?.id ?? null,
    awal: r
      ? {
          call: r.call,
          ec_p1: r.ec_p1,
          ec_p2: r.ec_p2,
          tunai_gonusa: Number(r.tunai_gonusa),
          nplus: r.nplus,
          transfer: Number(r.transfer),
          biaya: Number(r.biaya),
          items: r.rekap_harian_item.map((i) => ({ produk_id: i.produk_id, ec: i.ec, qty: i.qty })),
        }
      : null,
    produk: daftar,
    nplus: pNplus ? { id: pNplus.id, nama: pNplus.nama, tersedia: tersedia(pNplus.id) } : null,
  };
}
