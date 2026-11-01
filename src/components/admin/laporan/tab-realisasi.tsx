import Link from "next/link";
import { FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat, formatPeriode, formatTanggal } from "@/lib/format";
import { KODE_REALISASI, LABEL_KPI, kurangDariTarget, nilaiTarget, type LaporanRealisasi } from "@/lib/laporan/data";
import { cn } from "@/lib/utils";
import { KELAS_STATUS_KPI, LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";

export function TabRealisasi({ lap }: { lap: LaporanRealisasi }) {
  const { periode } = lap;
  const q = `periode=${periode.id}`;
  return (
    <div className="space-y-3">
      <form method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="realisasi" />
        <div className="space-y-1.5">
          <label htmlFor="periode" className="text-sm font-medium">
            Periode
          </label>
          <select
            id="periode"
            name="periode"
            defaultValue={periode.id}
            className="block h-9 rounded-md border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {lap.semuaPeriode.map((p) => (
              <option key={p.id} value={p.id}>
                {formatPeriode(p.bulan, p.tahun)}
                {p.status === "aktif" ? " (aktif)" : p.status === "ditutup" ? " (ditutup)" : ""}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" size="sm">
          Tampilkan
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/cetak/realisasi?${q}&cetak=1`} target="_blank">
              <Printer /> Cetak
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href={`/admin/laporan/pdf/realisasi?${q}`} target="_blank" rel="noopener">
              <FileDown /> PDF
            </a>
          </Button>
          <Button asChild size="sm">
            <a href={`/admin/laporan/excel/realisasi?${q}`}>
              <FileSpreadsheet /> Excel
            </a>
          </Button>
        </div>
      </form>
      <p className="text-sm text-muted-foreground">
        {formatTanggal(periode.tgl_mulai)} – {formatTanggal(periode.tgl_selesai)} · HK target {periode.hk_target}. Angka = realisasi / target; merah = di bawah
        target.
      </p>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Karyawan</TableHead>
              {KODE_REALISASI.map((k) => (
                <TableHead key={k} className="text-right">
                  {LABEL_KPI[k]}
                </TableHead>
              ))}
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lap.baris.map((b) => (
              <TableRow key={b.motoris.id}>
                <TableCell>
                  <div className="font-medium">{b.motoris.nama}</div>
                  <div className="text-xs text-muted-foreground">{b.motoris.id_karyawan}</div>
                </TableCell>
                {KODE_REALISASI.map((k) => (
                  <TableCell key={k} className="text-right tabular-nums">
                    <span className={cn("font-medium", kurangDariTarget(b, k) && "text-destructive")}>{formatBulat(b.realisasi ? b.realisasi[k] : null)}</span>
                    <span className="text-xs text-muted-foreground"> / {formatBulat(nilaiTarget(b.target, k))}</span>
                  </TableCell>
                ))}
                <TableCell>
                  {b.realisasi ? (
                    <span className="flex flex-wrap gap-1">
                      <Badge className={KELAS_STATUS_KPI[b.realisasi.status_kpi]}>{LABEL_STATUS_KPI[b.realisasi.status_kpi]}</Badge>
                      {b.realisasi.is_override && <Badge variant="outline">Override</Badge>}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Belum ada data</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
