import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Periode KPI" };

export default async function HalamanPeriodeKpi() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Periode KPI" />;
}
