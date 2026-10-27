import type { Metadata } from "next";
import { SegeraHadir } from "@/components/segera-hadir";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Insentif" };

export default async function HalamanInsentif() {
  await wajibPeran("admin");
  return <SegeraHadir judul="Insentif" />;
}
