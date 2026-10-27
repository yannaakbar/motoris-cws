import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Produk Gonusa" };

export default async function HalamanProdukGonusa() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Produk Gonusa" />;
}
