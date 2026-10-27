import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Laporan" };

export default async function HalamanLaporan() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Laporan" />;
}
