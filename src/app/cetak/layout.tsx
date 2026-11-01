import type { Metadata } from "next";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Cetak" };

// Halaman cetak laporan admin: tanpa sidebar, hitam-putih.
export default async function LayoutCetak({ children }: { children: React.ReactNode }) {
  await wajibPeran("admin");
  return <div className="min-h-dvh bg-white p-4 text-black print:p-0">{children}</div>;
}
