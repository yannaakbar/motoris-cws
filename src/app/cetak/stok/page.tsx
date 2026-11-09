import type { Metadata } from "next";
import { TombolCetak } from "@/components/cetak/tombol-cetak";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatBulat, formatTanggalPanjang, hariIniJakarta } from "@/lib/format";
import { muatCetakStok } from "@/lib/laporan/cetak-stok";
import { createClient } from "@/lib/supabase/server";
import { NAMA_DSO, skemaTanggal, type BarisStok } from "@/lib/validasi/laporan";

export const metadata: Metadata = { title: "Cetak stok" };

/** `tampilSatuan`: satuan ditulis di belakang nama, mis. "(renteng)", untuk tabel yang satuannya campur. */
function Bagian({ judul, satuan, baris, tampilSatuan = false }: { judul: string; satuan: string; baris: BarisStok[]; tampilSatuan?: boolean }) {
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
              {tampilSatuan && <span className="text-neutral-600"> ({b.satuan})</span>}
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
  const { hasil, error } = await muatCetakStok(supabase, tanggal);
  if (error || !hasil) throw new Error(error?.message ?? "Gagal memuat cetak stok");
  const { rokok, penambahan, gonusa } = hasil.kelompok;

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
      <Bagian judul="ROKOK" satuan="bks" baris={rokok} />
      <Bagian judul="PENAMBAHAN NON FLAT" satuan="satuan" baris={penambahan} tampilSatuan />
      <Bagian judul="GONUSA" satuan="satuan" baris={gonusa} tampilSatuan />
      {!rokok.length && !penambahan.length && !gonusa.length && <p className="text-center text-base">Belum ada bon stok pada tanggal ini.</p>}
    </div>
  );
}
