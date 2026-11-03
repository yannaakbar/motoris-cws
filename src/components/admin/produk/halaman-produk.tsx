import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_PRODUK, LABEL_PERAN, PERAN_KATEGORI, type BarisProduk, type KategoriProduk } from "@/lib/validasi/produk";
import { TabelProduk } from "./tabel-produk";

// Isi halaman /admin/produk-rokok dan /admin/produk-gonusa (server). Pemanggil wajib sudah memanggil wajibPeran("admin").
export async function HalamanProduk({ kategori, judul, deskripsi }: { kategori: KategoriProduk; judul: string; deskripsi: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_produk_harga_berlaku")
    .select(KOLOM_PRODUK)
    .eq("kategori", kategori)
    .order("urutan")
    .order("nama")
    .returns<BarisProduk[]>();

  const peran = PERAN_KATEGORI[kategori];
  const peranKosong = !error && !(data ?? []).some((p) => p.is_active && p.peran_kpi === peran);
  const flatTanpaTotal = kategori === "rokok" ? (data ?? []).filter((p) => p.is_active && p.is_flat && p.flat_total_gudang == null) : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{judul}</h1>
        <p className="text-sm text-muted-foreground">{deskripsi}</p>
      </div>
      {peranKosong && (
        <Alert className="border-warning">
          <TriangleAlert className="text-warning" />
          <AlertTitle>Belum ada produk aktif untuk {LABEL_PERAN[peran]}</AlertTitle>
          <AlertDescription>
            KPI {LABEL_PERAN[peran]} akan bernilai 0. Centang &quot;Dihitung sebagai {LABEL_PERAN[peran]}&quot; pada produk yang sesuai.
          </AlertDescription>
        </Alert>
      )}
      {flatTanpaTotal.length > 0 && (
        <Alert className="border-warning">
          <TriangleAlert className="text-warning" />
          <AlertTitle>{flatTanpaTotal.length} produk flat belum punya flat total bawaan</AlertTitle>
          <AlertDescription>
            {flatTanpaTotal.map((p) => p.nama).join(", ")}. Isi lewat Ubah produk atau per hari di menu Bon Stok; bila kosong, Cetak Stok memakai flat per motoris × jumlah
            motoris sementara dan menampilkan peringatan.
          </AlertDescription>
        </Alert>
      )}
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>Data produk gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : (
        <TabelProduk data={data ?? []} kategori={kategori} hariIni={hariIniJakarta()} />
      )}
    </div>
  );
}
