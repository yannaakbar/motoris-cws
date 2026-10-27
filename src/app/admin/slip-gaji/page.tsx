import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Slip Gaji" };

export default async function HalamanSlipGaji() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Slip Gaji" />;
}
