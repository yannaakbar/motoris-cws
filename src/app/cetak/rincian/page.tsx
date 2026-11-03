import type { Metadata } from "next";
import { LembarRincian } from "@/components/cetak/lembar-rincian";
import { TombolCetak } from "@/components/cetak/tombol-cetak";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatRincianBon } from "@/lib/bon-stok/rincian";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_PRODUK_BON, urutkanProduk, type BarisProdukBon } from "@/lib/validasi/bon-stok";
import { skemaTanggal } from "@/lib/validasi/laporan";

export const metadata: Metadata = { title: "Cetak rincian bon" };

export default async function HalamanCetakRincian({ searchParams }: { searchParams: Promise<{ tanggal?: string; cetak?: string }> }) {
  await wajibPeran("admin");
  const param = await searchParams;
  const tanggal = skemaTanggal.safeParse(param.tanggal).success ? param.tanggal! : hariIniJakarta();
  const supabase = await createClient();
  const { data: produk, error } = await supabase.from("produk").select(KOLOM_PRODUK_BON).returns<BarisProdukBon[]>();
  if (error) throw new Error(error.message);
  const rincian = await muatRincianBon(supabase, tanggal, urutkanProduk(produk));
  if (!rincian) throw new Error("Rincian bon gagal dimuat.");

  return (
    <div className="mx-auto max-w-[190mm]">
      <style>{"@page { size: A4 portrait; margin: 12mm; }"}</style>
      <div className="mb-3 print:hidden">
        <TombolCetak otomatis={param.cetak === "1"} />
      </div>
      <LembarRincian tanggal={tanggal} baris={rincian.rokok.filter((b) => b.total_bon > 0)} jumlah={rincian.jumlah_rokok} dicetakPada={new Date()} />
    </div>
  );
}
