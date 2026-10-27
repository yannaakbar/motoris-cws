import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Stok" };

export default async function HalamanStok() {
  await wajibPeran("motoris");
  return <SegeraHadir judul="Stok" />;
}
