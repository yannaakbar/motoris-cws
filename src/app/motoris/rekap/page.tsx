import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Rekap Harian" };

export default async function HalamanRekap() {
  await wajibPeran("motoris");
  return <SegeraHadir judul="Rekap Harian" />;
}
