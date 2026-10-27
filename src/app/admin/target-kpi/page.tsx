import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Target KPI" };

export default async function HalamanTargetKpi() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Target KPI" />;
}
