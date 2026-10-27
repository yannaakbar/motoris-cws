import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Setting" };

export default async function HalamanSetting() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Setting" />;
}
