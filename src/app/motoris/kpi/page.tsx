import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "KPI" };

export default async function HalamanKpi() {
  await wajibPeran("motoris");
  return <SegeraHadir judul="KPI" />;
}
