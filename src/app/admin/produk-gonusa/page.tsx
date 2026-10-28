import type { Metadata } from "next";
import { HalamanProduk } from "@/components/admin/produk/halaman-produk";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Produk Gonusa" };

export default async function HalamanProdukGonusa() {
  await wajibPeran("admin");
  return (
    <HalamanProduk
      kategori="gonusa"
      judul="Produk Gonusa"
      deskripsi="Master produk Gonusa (kopi, minuman, dll.), harga, dan penanda KPI Kopi. Kode dibuat otomatis."
    />
  );
}
