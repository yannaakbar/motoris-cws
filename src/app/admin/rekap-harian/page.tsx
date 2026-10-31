import type { Metadata } from "next";
import { TabelRekapAdmin, type BarisRekapAdmin } from "@/components/admin/rekap/tabel-rekap";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { tanggalValid } from "@/lib/validasi/bon-stok";
import { KOLOM_REKAP_TOTAL, type KolomRekapTotal } from "@/lib/validasi/rekap";

export const metadata: Metadata = { title: "Rekap Harian" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Param = { tanggal?: string | string[]; karyawan?: string | string[] };
type Motoris = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };
type Item = { rekap_id: string; produk_id: string; ec: number; qty: number; harga: number; produk: { nama: string; kategori: "rokok" | "gonusa"; urutan: number } | null };

export default async function HalamanRekapHarian({ searchParams }: { searchParams: Promise<Param> }) {
  await wajibPeran("admin");
  const param = await searchParams;
  const hariIni = hariIniJakarta();
  const tanggal = typeof param.tanggal === "string" && tanggalValid(param.tanggal) ? param.tanggal : hariIni;
  const karyawan = typeof param.karyawan === "string" && UUID.test(param.karyawan) ? param.karyawan : null;

  const supabase = await createClient();
  let kueri = supabase.from("v_rekap_harian_total").select(KOLOM_REKAP_TOTAL).eq("tanggal", tanggal);
  if (karyawan) kueri = kueri.eq("karyawan_id", karyawan);
  const [rekap, motoris] = await Promise.all([
    kueri.returns<KolomRekapTotal[]>(),
    supabase.from("profiles").select("id, id_karyawan, nama, status").eq("role", "motoris").order("nama").returns<Motoris[]>(),
  ]);

  const ids = (rekap.data ?? []).map((r) => r.id);
  const idNplus = [...new Set((rekap.data ?? []).flatMap((r) => (r.nplus_produk_id ? [r.nplus_produk_id] : [])))];
  const [item, produkNplus] = await Promise.all([
    ids.length
      ? supabase.from("rekap_harian_item").select("rekap_id, produk_id, ec, qty, harga, produk(nama, kategori, urutan)").in("rekap_id", ids).returns<Item[]>()
      : { data: [] as Item[], error: null },
    idNplus.length
      ? supabase.from("produk").select("id, nama").in("id", idNplus).returns<{ id: string; nama: string }[]>()
      : { data: [] as { id: string; nama: string }[], error: null },
  ]);

  const judul = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Rekap Harian</h1>
      <p className="text-sm text-muted-foreground">
        Rekap penjualan motoris per hari. Koreksi, tambah rekap terlewat, dan hapus wajib alasan dan tercatat di audit log.
      </p>
    </div>
  );

  if (rekap.error || motoris.error || item.error || produkNplus.error) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data rekap gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const nama = new Map(motoris.data.map((m) => [m.id, m]));
  const namaProdukNplus = new Map(produkNplus.data.map((p) => [p.id, p.nama]));
  const baris: BarisRekapAdmin[] = rekap.data
    .map((r) => ({
      ...r,
      nama: nama.get(r.karyawan_id)?.nama ?? "—",
      id_karyawan: nama.get(r.karyawan_id)?.id_karyawan ?? null,
      nama_nplus: r.nplus_produk_id ? (namaProdukNplus.get(r.nplus_produk_id) ?? null) : null,
      item: item.data
        .filter((i) => i.rekap_id === r.id)
        .sort((a, b) => (a.produk?.kategori ?? "").localeCompare(b.produk?.kategori ?? "") || (a.produk?.urutan ?? 0) - (b.produk?.urutan ?? 0))
        .map((i) => ({ produk_id: i.produk_id, nama: i.produk?.nama ?? "—", kategori: i.produk?.kategori ?? "rokok", ec: i.ec, qty: i.qty, harga: Number(i.harga) })),
    }))
    .sort((a, b) => a.nama.localeCompare(b.nama));

  const sudah = new Set(rekap.data.map((r) => r.karyawan_id));
  const belum = motoris.data.filter((m) => m.status === "aktif" && !sudah.has(m.id) && (!karyawan || m.id === karyawan));

  return (
    <div className="space-y-4">
      {judul}
      <TabelRekapAdmin
        tanggal={tanggal}
        hariIni={hariIni}
        karyawan={karyawan}
        motoris={motoris.data}
        baris={baris}
        belum={belum}
      />
    </div>
  );
}
