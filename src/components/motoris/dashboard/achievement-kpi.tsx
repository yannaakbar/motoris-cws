import { BadgeAchievementKpi, BarAchievement } from "@/components/dashboard/badge-achievement";
import { teksResmi, type AchievementKaryawan, type BarisAchievement } from "@/lib/achievement";
import { formatBulat } from "@/lib/format";
import { INFO_KPI } from "@/lib/validasi/target";

function Angka({ label, nilai }: { label: string; nilai: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="truncate text-sm font-medium tabular-nums">{nilai}</div>
    </div>
  );
}

function ItemKpi({ b }: { b: BarisAchievement }) {
  const resmi = teksResmi(b);
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{INFO_KPI[b.kpi].label}</span>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold tabular-nums">{b.persen == null ? "—" : `${b.persen}%`}</span>
          <BadgeAchievementKpi badge={b.badge} />
        </div>
      </div>
      <BarAchievement persen={b.persen} badge={b.badge} />
      <div className="grid grid-cols-3 gap-2">
        <Angka label="Realisasi / target" nilai={`${formatBulat(b.realisasi)} / ${formatBulat(b.target)}`} />
        <Angka label="Kekurangan" nilai={formatBulat(b.kekurangan)} />
        {b.kpi === "hk" ? (
          <Angka label="Sisa HK" nilai={formatBulat(b.sisa_hk)} />
        ) : (
          <Angka label="Butuh per hari" nilai={b.sisa_hk > 0 ? formatBulat(b.kebutuhan_per_hari) : "—"} />
        )}
      </div>
      {resmi && <p className="text-[11px] text-muted-foreground">{resmi}</p>}
    </li>
  );
}

/** Daftar 7 KPI satu motoris: badge, persen + bar, kekurangan, kebutuhan per hari (dari server). */
export function AchievementKpi({ data }: { data: AchievementKaryawan }) {
  return (
    <ul className="divide-y">
      {data.kpi.map((b) => (
        <ItemKpi key={b.kpi} b={b} />
      ))}
    </ul>
  );
}
