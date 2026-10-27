import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Bon Stok" };

export default async function HalamanBonStok() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Bon Stok" />;
}
