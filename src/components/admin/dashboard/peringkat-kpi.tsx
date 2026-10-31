"use client";

import { useState } from "react";
import { BadgeAchievementKpi } from "@/components/dashboard/badge-achievement";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AchievementKaryawan } from "@/lib/achievement";
import { formatBulat } from "@/lib/format";
import { cn } from "@/lib/utils";
import { INFO_KPI, KODE_KPI, type KodeKpi } from "@/lib/validasi/target";

/** Urutan motoris per KPI menurut realisasi (angka dari server; di sini hanya diurutkan). */
export function PeringkatKpi({ data }: { data: AchievementKaryawan[] }) {
  const [kpi, setKpi] = useState<KodeKpi>("call");
  const urut = data
    .flatMap((k) => {
      const b = k.kpi.find((x) => x.kpi === kpi);
      return b ? [{ k, b }] : [];
    })
    .sort((a, b) => b.b.realisasi - a.b.realisasi || a.k.nama.localeCompare(b.k.nama, "id"));

  return (
    <div className="space-y-3">
      <Select value={kpi} onValueChange={(v) => setKpi(v as KodeKpi)}>
        <SelectTrigger className="h-9! w-40" aria-label="Pilih KPI">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {KODE_KPI.map((k) => (
            <SelectItem key={k} value={k}>
              {INFO_KPI[k].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {urut.length ? (
        <ol className="space-y-1">
          {urut.map(({ k, b }, i) => (
            <li key={k.karyawan_id} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/60">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                  i < 3 ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{k.nama}</span>
              <span className="text-sm font-semibold tabular-nums">{formatBulat(b.realisasi)}</span>
              <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">/ {formatBulat(b.target)}</span>
              <BadgeAchievementKpi badge={b.badge} className="w-[84px] justify-center" />
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">Belum ada data</p>
      )}
      <p className="text-xs text-muted-foreground">{INFO_KPI[kpi].label}: {INFO_KPI[kpi].satuan}.</p>
    </div>
  );
}
