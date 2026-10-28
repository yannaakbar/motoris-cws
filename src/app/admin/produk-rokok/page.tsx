import type { Metadata } from "next";
import { HalamanProduk } from "@/components/admin/produk/halaman-produk";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Produk Rokok" };

export default async function HalamanProdukRokok() {
  await wajibPeran("admin");
  return (
    <HalamanProduk
      kategori="rokok"
      judul="Produk Rokok"
      deskripsi="Master produk rokok, harga, produk flat, dan penanda EC GDP. Satuan rokok selalu bks."
    />
  );
}
