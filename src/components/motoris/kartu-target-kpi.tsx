import { Badge } from "@/components/ui/badge";
import { formatBulat } from "@/lib/format";
import { INFO_KPI, KODE_KPI, KPI_PENENTU, type NilaiTarget } from "@/lib/validasi/target";

// Satu kartu per KPI: target + tempat realisasi & achievement (modul 4.2/4.10).
export function GridTargetKpi({ target }: { target: NilaiTarget }) {
  return (
    <ul className="grid grid-cols-2 gap-2">
      {KODE_KPI.map((k) => {
        const kosong = KPI_PENENTU.includes(k) && Number(target[k]) === 0;
        return (
          <li key={k} className="rounded-lg border bg-background p-3">
            <div className="flex items-start justify-between gap-1">
              <span className="text-sm font-medium">{INFO_KPI[k].label}</span>
              {kosong && <Badge className="bg-warning px-1.5 text-[10px] text-warning-foreground">Belum ada</Badge>}
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{formatBulat(Number(target[k]))}</p>
            <p className="text-xs text-muted-foreground">target {INFO_KPI[k].satuan}</p>
            <div className="mt-2 border-t pt-2 text-xs text-muted-foreground">
              Realisasi <span className="float-right">—</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
