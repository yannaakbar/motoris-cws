import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Produk Rokok" };

export default async function HalamanProdukRokok() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Produk Rokok" />;
}
