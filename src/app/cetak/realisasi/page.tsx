import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TombolCetak } from "@/components/cetak/tombol-cetak";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatBulat, formatPeriode, formatTanggal, hariIniJakarta } from "@/lib/format";
import { KODE_REALISASI, LABEL_KPI, kurangDariTarget, muatLaporanRealisasi, nilaiTarget } from "@/lib/laporan/data";
import { createClient } from "@/lib/supabase/server";
import { LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";

export const metadata: Metadata = { title: "Cetak realisasi KPI" };

export default async function HalamanCetakRealisasi({ searchParams }: { searchParams: Promise<{ periode?: string; cetak?: string }> }) {
  await wajibPeran("admin");
  const param = await searchParams;
  const supabase = await createClient();
  const lap = await muatLaporanRealisasi(supabase, param.periode ?? null);
  if (!lap) throw new Error("Data realisasi gagal dimuat");
  if (!lap.periode) notFound();
  const { periode } = lap;

  return (
    <div>
      <style>{"@page { size: A4 landscape; margin: 10mm; }"}</style>
      <div className="mb-3 print:hidden">
        <TombolCetak otomatis={param.cetak === "1"} />
      </div>
      <header className="mb-3 text-center">
        <h1 className="text-base font-bold tracking-wide">CWS KUNINGAN</h1>
        <p className="text-sm font-semibold">LAPORAN REALISASI KPI</p>
        <p className="text-xs">
          Periode {formatPeriode(periode.bulan, periode.tahun)} · {formatTanggal(periode.tgl_mulai)} – {formatTanggal(periode.tgl_selesai)} · HK target{" "}
          {periode.hk_target} · Tanggal cetak {formatTanggal(hariIniJakarta())}
        </p>
      </header>
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr>
            <th className="w-8 border border-black py-1">No</th>
            <th className="border border-black py-1 text-left">Karyawan</th>
            {KODE_REALISASI.map((k) => (
              <th key={k} className="border border-black py-1 text-right">
                {LABEL_KPI[k]}
              </th>
            ))}
            <th className="border border-black py-1">Status</th>
          </tr>
        </thead>
        <tbody>
          {lap.baris.map((b, i) => (
            <tr key={b.motoris.id}>
              <td className="border border-black px-1 py-0.5 text-center">{i + 1}</td>
              <td className="border border-black px-1 py-0.5">{b.motoris.nama}</td>
              {KODE_REALISASI.map((k) => (
                <td key={k} className={`border border-black px-1 py-0.5 text-right tabular-nums ${kurangDariTarget(b, k) ? "font-bold underline" : ""}`}>
                  {b.realisasi ? `${formatBulat(b.realisasi[k])} / ${formatBulat(nilaiTarget(b.target, k))}` : "—"}
                </td>
              ))}
              <td className="border border-black px-1 py-0.5 text-center">
                {b.realisasi ? LABEL_STATUS_KPI[b.realisasi.status_kpi] : "Belum ada data"}
                {b.realisasi?.is_override ? "*" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[10px]">Angka = realisasi / target. Tebal bergaris bawah = di bawah target. * = override manual.</p>
    </div>
  );
}
