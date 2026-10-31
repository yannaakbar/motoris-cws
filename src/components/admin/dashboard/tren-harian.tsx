"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatBulat } from "@/lib/format";

export type BarisTren = { tanggal: string; call: number; ec_p1: number; omset: number };

const SERI = [
  { kunci: "call", label: "Call", satuan: "kunjungan" },
  { kunci: "ec_p1", label: "EC P1", satuan: "outlet" },
  { kunci: "omset", label: "Omset", satuan: "bks rokok" },
] as const;

const formatTglPendek = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const tglPendek = (t: string) => formatTglPendek.format(new Date(`${t}T00:00:00Z`));

/**
 * Total semua motoris per hari kerja (angka dari tren_harian_periode).
 * Satu grafik per metrik (skala Omset jauh lebih besar; tidak memakai dua sumbu Y).
 */
export function TrenHarian({ data }: { data: BarisTren[] }) {
  if (!data.length) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Belum ada hari kerja di periode ini.</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {SERI.map((s) => {
        const config = { [s.kunci]: { label: s.label, color: "var(--foreground)" } } satisfies ChartConfig;
        const terakhir = data[data.length - 1];
        return (
          <figure key={s.kunci} className="min-w-0">
            <figcaption className="mb-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">{s.label}</span>
              <span className="text-xs text-muted-foreground">
                {tglPendek(terakhir.tanggal)}: <span className="font-medium text-foreground tabular-nums">{formatBulat(terakhir[s.kunci])}</span> {s.satuan}
              </span>
            </figcaption>
            <ChartContainer config={config} className="aspect-auto h-40 w-full">
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="tanggal" tickLine={false} axisLine={false} tickMargin={6} minTickGap={16} tickFormatter={tglPendek} />
                <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(v: number) => formatBulat(v)} />
                <ChartTooltip cursor content={<ChartTooltipContent labelFormatter={(v) => tglPendek(String(v))} />} />
                <Line
                  dataKey={s.kunci}
                  type="monotone"
                  stroke={`var(--color-${s.kunci})`}
                  strokeWidth={2}
                  dot={data.length <= 12 ? { r: 3 } : false}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ChartContainer>
          </figure>
        );
      })}
    </div>
  );
}
