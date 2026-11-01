import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { CSS_CETAK_SETORAN, LembarSetoran } from "@/components/cetak/lembar-setoran";
import { TombolCetak } from "@/components/cetak/tombol-cetak";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { PESAN_REKAP_BERUBAH, skemaIdCetak, type DataSetoran } from "@/lib/validasi/laporan";

export const metadata: Metadata = { title: "Cetak setoran" };

export default async function HalamanCetakSetoran({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cetak?: string }>;
}) {
  await wajibPeran("admin");
  const cek = skemaIdCetak.safeParse((await params).id);
  if (!cek.success) notFound();
  const { cetak } = await searchParams;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ambil_cetak_setoran", { p_id: cek.data });
  if (error) {
    if (error.code === "P0002") notFound();
    throw new Error(error.message);
  }
  const d = data as DataSetoran;

  return (
    <>
      <style>{CSS_CETAK_SETORAN}</style>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <TombolCetak otomatis={cetak === "1" && !d.berubah} />
        <span className="text-sm text-neutral-600">A4 potret · 2 salinan berdampingan (potong di garis putus-putus). Cetakan ini snapshot saat dicetak.</span>
      </div>
      {d.berubah && (
        <p className="mb-3 flex items-center gap-2 rounded-md border border-black p-2 text-sm font-medium print:hidden">
          <AlertTriangle className="size-4" /> {PESAN_REKAP_BERUBAH}. Cetak ulang dari menu Laporan → Setoran harian.
        </p>
      )}
      <LembarSetoran d={d} />
    </>
  );
}
