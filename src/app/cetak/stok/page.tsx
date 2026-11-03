import type { Metadata } from "next";
import { TombolCetak } from "@/components/cetak/tombol-cetak";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatBulat, formatTanggalPanjang, hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { NAMA_DSO, skemaTanggal, type BarisStok, type DataCetakStok } from "@/lib/validasi/laporan";

export const metadata: Metadata = { title: "Cetak stok" };

function Bagian({ judul, satuan, baris }: { judul: string; satuan: string; baris: BarisStok[] }) {
  if (!baris.length) return null;
  return (
    <table className="mb-4 w-full border-collapse text-sm">
      <thead>
        <tr>
          <th colSpan={6} className="border border-black bg-neutral-100 px-1 py-1 text-left font-bold">
            {judul}
          </th>
        </tr>
        <tr>
          <th className="w-10 border border-black px-1 py-0.5 whitespace-nowrap">No</th>
          <th className="border border-black px-1 py-0.5 text-left whitespace-nowrap">Brand</th>
          <th className="border border-black px-1 py-0.5 text-right whitespace-nowrap">Stok Awal ({satuan})</th>
          <th className="border border-black px-1 py-0.5 text-right whitespace-nowrap">Penjualan</th>
          <th className="border border-black px-1 py-0.5 text-right whitespace-nowrap">Sisa</th>
          <th className="border border-black px-1 py-0.5 text-right whitespace-nowrap">Sisa Pembawaan</th>
        </tr>
      </thead>
      <tbody>
        {baris.map((b, i) => (
          <tr key={b.produk_id}>
            <td className="border border-black px-1 py-0.5 text-center text-base tabular-nums">{i + 1}</td>
            <td className="border border-black px-1 py-0.5">
              {b.label}
              {b.bagian === "tanpa_bon_awal" && <span className="text-neutral-600"> ({b.satuan})</span>}
            </td>
            <td className="border border-black px-1 py-0.5 text-right text-base tabular-nums whitespace-nowrap">{formatBulat(b.stok_awal)}</td>
            <td className="border border-black px-1 py-0.5 text-right text-base tabular-nums whitespace-nowrap">{formatBulat(b.penjualan)}</td>
            <td className="border border-black px-1 py-0.5 text-right text-base tabular-nums whitespace-nowrap">{formatBulat(b.sisa)}</td>
            <td className="border border-black px-1 py-0.5 text-right text-base tabular-nums whitespace-nowrap">{formatBulat(b.sisa_pembawaan)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function HalamanCetakStok({ searchParams }: { searchParams: Promise<{ tanggal?: string; cetak?: string }> }) {
  await wajibPeran("admin");
  const param = await searchParams;
  const tanggal = skemaTanggal.safeParse(param.tanggal).success ? param.tanggal! : hariIniJakarta();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("data_cetak_stok", { p_tanggal: tanggal });
  if (error) throw new Error(error.message);
  const d = data as DataCetakStok;

  return (
    <div className="mx-auto max-w-[190mm]">
      <style>{"@page { size: A4 portrait; margin: 12mm; }"}</style>
      <div className="mb-3 print:hidden">
        <TombolCetak otomatis={param.cetak === "1"} />
      </div>
      <header className="mb-3 text-center">
        <h1 className="text-lg font-bold uppercase tracking-wide">{NAMA_DSO}</h1>
        <p className="text-base">Stok Rokok · {formatTanggalPanjang(tanggal)}</p>
      </header>
      <Bagian judul="ROKOK" satuan="bks" baris={d.rokok} />
      <Bagian judul="KOPI / GONUSA" satuan="renteng" baris={d.gonusa} />
      <Bagian judul="PENAMBAHAN NON FLAT" satuan="satuan" baris={d.tanpa_bon_awal} />
      {!d.rokok.length && !d.gonusa.length && !d.tanpa_bon_awal.length && <p className="text-center text-base">Belum ada bon stok pada tanggal ini.</p>}
    </div>
  );
}
