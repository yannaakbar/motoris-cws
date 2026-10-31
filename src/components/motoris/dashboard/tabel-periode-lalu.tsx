import { BarAchievement } from "@/components/dashboard/badge-achievement";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AchievementKaryawan } from "@/lib/achievement";
import { formatBulat } from "@/lib/format";
import { INFO_KPI } from "@/lib/validasi/target";

/** Realisasi vs target periode sebelumnya, progress per KPI. */
export function TabelPeriodeLalu({ data }: { data: AchievementKaryawan }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-0">KPI</TableHead>
          <TableHead className="text-right">Target</TableHead>
          <TableHead className="text-right">Real</TableHead>
          <TableHead className="w-[38%] pr-0">Capaian</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.kpi.map((b) => (
          <TableRow key={b.kpi}>
            <TableCell className="pl-0 font-medium">{INFO_KPI[b.kpi].label}</TableCell>
            <TableCell className="text-right tabular-nums">{formatBulat(b.target)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatBulat(b.realisasi)}</TableCell>
            <TableCell className="pr-0">
              <div className="flex items-center gap-2">
                <BarAchievement persen={b.persen} badge={b.badge} className="flex-1" />
                <span className="w-9 text-right text-xs tabular-nums">{b.persen == null ? "—" : `${b.persen}%`}</span>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
