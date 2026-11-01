import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { TombolCetak } from "@/components/cetak/tombol-cetak";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatRupiah, formatTanggalPanjang } from "@/lib/format";
import { keteranganSetoran } from "@/lib/laporan/setoran";
import { createClient } from "@/lib/supabase/server";
import { JUDUL_SETORAN, PESAN_REKAP_BERUBAH, labelPecahan, skemaIdCetak, type DataSetoran } from "@/lib/validasi/laporan";

export const metadata: Metadata = { title: "Cetak setoran" };

const formatWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

function Salinan({ d }: { d: DataSetoran }) {
  const ringkasan: [string, number, boolean?][] = [
    ["Setoran Tunai / Kanvas (Sub Total)", d.sub_total, true],
    ...(d.jenis === "rokok" ? ([["Total Transfer", d.total_transfer]] as [string, number][]) : []),
    ["Net Setoran", d.net_setoran, true],
    ...(d.jenis === "rokok" ? ([["Total Biaya", d.total_biaya]] as [string, number][]) : []),
    ["Jumlah Fisik Uang", d.jumlah_fisik, true],
    ["Uang Logam", d.uang_logam],
    ["Uang Kertas", d.uang_kertas, true],
  ];
  return (
    <section className="flex flex-col border border-black p-3 text-[10px] leading-tight">
      <h1 className="text-center text-[12px] font-bold uppercase tracking-wide">{JUDUL_SETORAN[d.jenis]}</h1>
      <div className="mt-1 mb-2 flex justify-between">
        <span>Tanggal: {formatTanggalPanjang(d.tanggal)}</span>
        <span>PGL: {d.nama_pgl || "................"}</span>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-black">
            <th className="w-6 py-0.5 text-center">No</th>
            <th className="py-0.5 text-left">Nama Motoris</th>
            <th className="py-0.5 text-right">Nominal Penjualan</th>
            <th className="py-0.5 pl-2 text-left">Keterangan</th>
          </tr>
        </thead>
        <tbody>
          {d.baris.map((b) => (
            <tr key={b.karyawan_id} className="border-b border-neutral-300">
              <td className="py-0.5 text-center">{b.no}</td>
              <td className="py-0.5">{b.nama}</td>
              <td className="py-0.5 text-right tabular-nums">{formatRupiah(b.nominal)}</td>
              <td className="py-0.5 pl-2">{keteranganSetoran(b, d.jenis)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="mt-2 w-full border-collapse">
        <tbody>
          {ringkasan.map(([label, nilai, tebal]) => (
            <tr key={label} className={tebal ? "font-bold" : undefined}>
              <td className="py-0.5">{label}</td>
              <td className="py-0.5 text-right tabular-nums">{formatRupiah(nilai)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 font-bold">Rincian uang kertas</div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-black">
            <th className="py-0.5 text-left">Pecahan</th>
            <th className="py-0.5 text-right">Lembar</th>
            <th className="py-0.5 text-right">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {d.rincian_pecahan.map((p) => (
            <tr key={p.nominal} className="border-b border-neutral-300">
              <td className="py-0.5">{labelPecahan(p.nominal)}</td>
              <td className="py-0.5 text-right tabular-nums">{p.lembar}</td>
              <td className="py-0.5 text-right tabular-nums">{formatRupiah(p.rp)}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td className="py-0.5" colSpan={2}>
              Total pecahan
            </td>
            <td className="py-0.5 text-right tabular-nums">{formatRupiah(d.total_pecahan)}</td>
          </tr>
        </tbody>
      </table>
      {d.selisih_pecahan !== 0 && <p className="mt-1">Selisih terhadap Uang Kertas: {formatRupiah(d.selisih_pecahan)}</p>}

      <div className="mt-auto grid grid-cols-2 gap-4 pt-4 text-center">
        <div>
          <div>Dibuat oleh</div>
          <div className="mt-10 border-t border-black pt-0.5">{d.nama_pgl || "PGL/Admin"}</div>
          <div>PGL/Admin</div>
        </div>
        <div>
          <div>Diterima oleh</div>
          <div className="mt-10 border-t border-black pt-0.5">&nbsp;</div>
          <div>Cashier</div>
        </div>
      </div>
      {d.dicetak_pada && <p className="mt-2 text-[8px] text-neutral-600">Dicetak {formatWaktu.format(new Date(d.dicetak_pada))}</p>}
    </section>
  );
}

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
      <style>{"@page { size: A4 landscape; margin: 8mm; }"}</style>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <TombolCetak otomatis={cetak === "1" && !d.berubah} />
        <span className="text-sm text-neutral-600">A4 landscape · 2 salinan berdampingan. Cetakan ini snapshot saat dicetak.</span>
      </div>
      {d.berubah && (
        <p className="mb-3 flex items-center gap-2 rounded-md border border-black p-2 text-sm font-medium print:hidden">
          <AlertTriangle className="size-4" /> {PESAN_REKAP_BERUBAH}. Cetak ulang dari menu Laporan → Setoran harian.
        </p>
      )}
      <div className="grid grid-cols-2 gap-[8mm]">
        <Salinan d={d} />
        <Salinan d={d} />
      </div>
    </>
  );
}
