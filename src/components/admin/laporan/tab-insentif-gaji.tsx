import { FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NAMA_BULAN, formatPeriode, formatRupiah, formatTanggal } from "@/lib/format";
import type { LaporanInsentifGaji } from "@/lib/laporan/data";
import { KELAS_STATUS_KPI, LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";

const LABEL_SLIP = { draft: "Draft", final: "Final", dibayar: "Dibayar" } as const;

function geser(bulan: number, tahun: number, n: number) {
  const i = tahun * 12 + (bulan - 1) + n;
  return { bulan: (i % 12) + 1, tahun: Math.floor(i / 12) };
}

export function TabInsentifGaji({ lap }: { lap: LaporanInsentifGaji }) {
  const bulanIni = formatPeriode(lap.bulan, lap.tahun);
  const b1 = geser(lap.bulan, lap.tahun, 1);
  const s1 = geser(lap.bulan, lap.tahun, -1);
  const tahunPilihan = Array.from({ length: 6 }, (_, i) => lap.tahun - 3 + i);
  const totalInsentif = lap.insentif.reduce((a, b) => a + (b.insentif?.total ?? 0), 0);
  const total = lap.slip.reduce(
    (a, s) => ({ terima: a.terima + s.total_penerimaan, potong: a.potong + s.total_potongan, diterima: a.diterima + s.diterima }),
    { terima: 0, potong: 0, diterima: 0 },
  );
  const kelasSelect =
    "block h-9 rounded-md border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="insentif" />
        <div className="space-y-1.5">
          <label htmlFor="ig-bulan" className="text-sm font-medium">
            Bulan
          </label>
          <select id="ig-bulan" name="bulan" defaultValue={lap.bulan} className={kelasSelect}>
            {NAMA_BULAN.map((n, i) => (
              <option key={n} value={i + 1}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ig-tahun" className="text-sm font-medium">
            Tahun
          </label>
          <select id="ig-tahun" name="tahun" defaultValue={lap.tahun} className={kelasSelect}>
            {tahunPilihan.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" size="sm">
          Tampilkan
        </Button>
        <Button asChild size="sm" className="ml-auto">
          <a href={`/admin/laporan/excel/insentif-gaji?bulan=${lap.bulan}&tahun=${lap.tahun}`}>
            <FileSpreadsheet /> Excel (2 sheet)
          </a>
        </Button>
      </form>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Insentif periode KPI {bulanIni}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {lap.periode ? `Dibayar di slip gaji ${formatPeriode(b1.bulan, b1.tahun)}.` : `Periode KPI ${bulanIni} belum dibuat.`}
          </p>
        </CardHeader>
        {lap.periode && (
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Karyawan</TableHead>
                  <TableHead>Status KPI</TableHead>
                  <TableHead className="text-right">Insentif</TableHead>
                  <TableHead>Status bayar</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lap.insentif.map(({ motoris, insentif: i }) => (
                  <TableRow key={motoris.id}>
                    <TableCell>
                      <div className="font-medium">{motoris.nama}</div>
                      <div className="text-xs text-muted-foreground">{motoris.id_karyawan}</div>
                    </TableCell>
                    <TableCell>
                      {i ? (
                        <Badge className={KELAS_STATUS_KPI[i.status_kpi]}>{LABEL_STATUS_KPI[i.status_kpi]}</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Belum di-generate</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{i ? formatRupiah(i.total) : "—"}</TableCell>
                    <TableCell className="text-sm">
                      {i ? (i.status_bayar === "sudah" ? `Dibayar ${formatTanggal(i.dibayar_pada)}` : "Belum dibayar") : "—"}
                      {i?.status_slip && <span className="text-xs text-muted-foreground"> · slip {LABEL_SLIP[i.status_slip].toLowerCase()}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2}>Total</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(totalInsentif)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Slip gaji {bulanIni}</CardTitle>
          <p className="text-sm text-muted-foreground">Insentif di slip ini = insentif periode KPI {formatPeriode(s1.bulan, s1.tahun)}.</p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {lap.slip.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Karyawan</TableHead>
                  <TableHead className="text-right">Insentif</TableHead>
                  <TableHead className="text-right">Penerimaan</TableHead>
                  <TableHead className="text-right">Potongan</TableHead>
                  <TableHead className="text-right">Diterima</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lap.slip.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-medium">{s.nama}</div>
                      <div className="text-xs text-muted-foreground">{s.nomor_slip}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(s.insentif)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(s.total_penerimaan)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(s.total_potongan)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatRupiah(s.diterima)}</TableCell>
                    <TableCell>
                      <Badge variant={s.status === "dibayar" ? "default" : "outline"}>{LABEL_SLIP[s.status]}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2}>Total</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(total.terima)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(total.potong)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(total.diterima)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">Belum ada slip gaji {bulanIni}.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
