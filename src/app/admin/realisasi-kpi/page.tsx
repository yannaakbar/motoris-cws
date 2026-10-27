import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Realisasi KPI" };

export default async function HalamanRealisasiKpi() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Realisasi KPI" />;
}
