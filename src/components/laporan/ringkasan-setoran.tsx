import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DataSetoran } from "@/lib/validasi/laporan";

/** Baris ringkasan setoran (PRD 4.16): angka dari server. */
export function RingkasanSetoran({ data }: { data: DataSetoran }) {
  const baris: [string, number, boolean?][] = [
    ["Setoran Tunai / Kanvas (Sub Total)", data.sub_total],
    ...(data.jenis === "rokok" ? ([["Total Transfer", data.total_transfer]] as [string, number][]) : []),
    ["Net Setoran", data.net_setoran, true],
    ...(data.jenis === "rokok" ? ([["Total Biaya", data.total_biaya]] as [string, number][]) : []),
    ["Jumlah Fisik Uang", data.jumlah_fisik, true],
    ["Uang Logam", data.uang_logam],
    ["Uang Kertas", data.uang_kertas, true],
  ];
  return (
    <dl className="divide-y rounded-md border text-sm">
      {baris.map(([label, nilai, tebal]) => (
        <div key={label} className={cn("flex justify-between gap-4 px-3 py-1.5", tebal && "font-semibold")}>
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatRupiah(nilai)}</dd>
        </div>
      ))}
    </dl>
  );
}
