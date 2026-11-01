import { formatRupiah } from "@/lib/format";
import { PENERIMAAN, daftarPotongan, type BarisSlip } from "@/lib/validasi/slip";

function Bagian({ judul, baris, total, labelTotal }: { judul: string; baris: { label: string; nilai: number }[]; total: number; labelTotal: string }) {
  return (
    <div>
      <p className="border-b border-foreground pb-1 text-sm font-semibold">{judul}</p>
      <dl className="divide-y text-sm">
        {baris.map((b) => (
          <div key={b.label} className="flex justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">{b.label}</dt>
            <dd className="tabular-nums">{formatRupiah(b.nilai)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 py-1.5 font-semibold">
          <dt>{labelTotal}</dt>
          <dd className="tabular-nums">{formatRupiah(total)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Rincian komponen slip (admin & motoris). */
export function RincianSlip({ slip }: { slip: BarisSlip }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Bagian
          judul="Penerimaan"
          baris={PENERIMAAN.map((k) => ({ label: k.label, nilai: Number(slip[k.kunci]) }))}
          total={slip.total_penerimaan}
          labelTotal="Total Pendapatan"
        />
        <Bagian
          judul="Potongan"
          baris={daftarPotongan(slip).map((k) => ({ label: k.label, nilai: Number(slip[k.kunci]) }))}
          total={slip.total_potongan}
          labelTotal="Total Potongan"
        />
      </div>
      <div className="flex items-center justify-between rounded-md bg-primary px-3 py-2 text-primary-foreground">
        <span className="text-sm font-medium">Total Diterima</span>
        <span className="text-lg font-semibold tabular-nums">{formatRupiah(slip.diterima)}</span>
      </div>
    </div>
  );
}
