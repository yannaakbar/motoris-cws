import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { KELAS_BADGE, KELAS_BAR, LABEL_BADGE, type BadgeAchievement } from "@/lib/achievement";
import { cn } from "@/lib/utils";

export function BadgeAchievementKpi({ badge, className }: { badge: BadgeAchievement; className?: string }) {
  return <Badge className={cn(KELAS_BADGE[badge], className)}>{LABEL_BADGE[badge]}</Badge>;
}

/** Progress bar achievement; persen null (tanpa target) → bar kosong. Lebar maks 100%. */
export function BarAchievement({ persen, badge, className }: { persen: number | null; badge: BadgeAchievement; className?: string }) {
  const nilai = Math.min(100, Math.max(0, persen ?? 0));
  return (
    <Progress
      value={nilai}
      className={cn("h-2", className)}
      indicatorClassName={KELAS_BAR[badge]}
      aria-label={persen == null ? "Tanpa target" : `${persen}%`}
    />
  );
}
