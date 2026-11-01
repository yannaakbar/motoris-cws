import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RingkasInsentif } from "@/lib/dashboard/insentif";
import { formatPeriode, formatRupiah, formatTanggal } from "@/lib/format";
import { KELAS_STATUS_KPI, LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";

export function RiwayatInsentif({ riwayat }: { riwayat: RingkasInsentif[] | null }) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="text-base">Riwayat insentif</CardTitle>
        {riwayat === null ? (
          <CardDescription>Riwayat insentif gagal dimuat. Muat ulang halaman.</CardDescription>
        ) : (
          !riwayat.length && <CardDescription>Belum ada insentif. Insentif dibuat admin setelah periode KPI.</CardDescription>
        )}
      </CardHeader>
      {!!riwayat?.length && (
        <CardContent>
          <ul className="divide-y">
            {riwayat.map((r) => (
              <li key={r.id} className="flex min-h-11 items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="font-medium">{formatPeriode(r.bulan, r.tahun)}</div>
                  <Badge className={KELAS_STATUS_KPI[r.status_kpi]}>{LABEL_STATUS_KPI[r.status_kpi]}</Badge>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-semibold tabular-nums">{formatRupiah(r.total)}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.status_bayar === "sudah" ? `Dibayar ${formatTanggal(r.dibayar_pada)}` : "Belum dibayar"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
