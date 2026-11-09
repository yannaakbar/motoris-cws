"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatBulat } from "@/lib/format";

export type BarisTren = { tanggal: string; call: number; ec_p1: number; ec_p2: number; ec_gdp: number; omset: number };

type KunciTren = Exclude<keyof BarisTren, "tanggal">;
type Garis = { kunci: KunciTren; label: string; warna: string; putus?: boolean };

// EC P1/P2/GDP satu grafik (skala sama, satuan outlet); dibedakan warna + garis putus (tanpa kuning: kontras).
const GRAFIK: { judul: string; satuan: string; garis: Garis[] }[] = [
  { judul: "Call", satuan: "kunjungan", garis: [{ kunci: "call", label: "Call", warna: "var(--foreground)" }] },
  {
    judul: "EC",
    satuan: "outlet",
    garis: [
      { kunci: "ec_p1", label: "EC P1", warna: "var(--foreground)" },
      { kunci: "ec_p2", label: "EC P2", warna: "var(--muted-foreground)" },
      { kunci: "ec_gdp", label: "EC GDP", warna: "var(--foreground)", putus: true },
    ],
  },
  { judul: "Omset", satuan: "bks rokok", garis: [{ kunci: "omset", label: "Omset", warna: "var(--foreground)" }] },
];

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
  const terakhir = data[data.length - 1];
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {GRAFIK.map((g) => {
        const config = Object.fromEntries(g.garis.map((l) => [l.kunci, { label: l.label, color: l.warna }])) satisfies ChartConfig;
        const banyak = g.garis.length > 1;
        return (
          <figure key={g.judul} className="min-w-0">
            <figcaption className="mb-1 space-y-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{g.judul}</span>
                <span className="text-xs text-muted-foreground">
                  {tglPendek(terakhir.tanggal)}
                  {!banyak && (
                    <>
                      : <span className="font-medium text-foreground tabular-nums">{formatBulat(terakhir[g.garis[0].kunci])}</span> {g.satuan}
                    </>
                  )}
                </span>
              </div>
              {banyak && (
                <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {g.garis.map((l) => (
                    <li key={l.kunci} className="flex items-center gap-1">
                      <svg aria-hidden width="14" height="6" className="shrink-0">
                        <line x1="0" y1="3" x2="14" y2="3" stroke={l.warna} strokeWidth="2" strokeDasharray={l.putus ? "4 2" : undefined} />
                      </svg>
                      {l.label} <span className="font-medium text-foreground tabular-nums">{formatBulat(terakhir[l.kunci])}</span>
                    </li>
                  ))}
                </ul>
              )}
            </figcaption>
            <ChartContainer config={config} className="aspect-auto h-40 w-full">
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="tanggal" tickLine={false} axisLine={false} tickMargin={6} minTickGap={16} tickFormatter={tglPendek} />
                <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(v: number) => formatBulat(v)} />
                <ChartTooltip cursor content={<ChartTooltipContent labelFormatter={(v) => tglPendek(String(v))} />} />
                {g.garis.map((l) => (
                  <Line
                    key={l.kunci}
                    dataKey={l.kunci}
                    type="monotone"
                    stroke={`var(--color-${l.kunci})`}
                    strokeWidth={2}
                    strokeDasharray={l.putus ? "5 3" : undefined}
                    dot={!banyak && data.length <= 12 ? { r: 3 } : false}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ChartContainer>
          </figure>
        );
      })}
    </div>
  );
}
