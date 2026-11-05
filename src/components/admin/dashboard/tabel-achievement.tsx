"use client";

import { Fragment, useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type ExpandedState,
  type FilterFn,
} from "@tanstack/react-table";
import { ChevronDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { BadgeAchievementKpi, BarAchievement } from "@/components/dashboard/badge-achievement";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BADGE_KESELURUHAN, KELAS_BAR, LABEL_BADGE, teksInfoPeriode, teksResmi, type AchievementKaryawan } from "@/lib/achievement";
import { formatBulat } from "@/lib/format";
import { cn } from "@/lib/utils";
import { INFO_KPI } from "@/lib/validasi/target";

const cariNamaAtauId: FilterFn<AchievementKaryawan> = (row, _kolom, nilai: string) => {
  const q = nilai.trim().toLowerCase();
  if (!q) return true;
  return row.original.nama.toLowerCase().includes(q) || (row.original.id_karyawan ?? "").toLowerCase().includes(q);
};

/** 7 KPI satu motoris (baris yang dibuka). */
function DetailKpi({ data }: { data: AchievementKaryawan }) {
  return (
    <div className="overflow-x-auto">
      <p className="pb-1 text-xs text-muted-foreground">{teksInfoPeriode(data)}</p>
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="py-1 text-left font-medium">KPI</th>
            <th className="py-1 text-right font-medium">Target</th>
            <th className="py-1 text-right font-medium">Realisasi</th>
            <th className="w-40 py-1 pl-4 text-left font-medium">Capaian</th>
            <th className="py-1 text-right font-medium">Kurang</th>
            <th className="py-1 text-right font-medium">Butuh/hari</th>
            <th className="py-1 pl-3 text-left font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {data.kpi.map((b) => (
            <tr key={b.kpi} className="border-t border-border/60">
              <td className="py-1.5 font-medium">{INFO_KPI[b.kpi].label}</td>
              <td className="py-1.5 text-right tabular-nums">{formatBulat(b.target)}</td>
              <td className="py-1.5 text-right tabular-nums">
                {formatBulat(b.realisasi)}
                {teksResmi(b) && <div className="text-[11px] text-muted-foreground">{teksResmi(b)}</div>}
              </td>
              <td className="py-1.5 pl-4">
                <div className="flex items-center gap-2">
                  <BarAchievement persen={b.persen} badge={b.badge} className="flex-1" />
                  <span className="w-10 text-right text-xs tabular-nums">{b.persen == null ? "—" : `${b.persen}%`}</span>
                </div>
              </td>
              <td className="py-1.5 text-right tabular-nums">{formatBulat(b.kekurangan)}</td>
              <td className="py-1.5 text-right tabular-nums">{b.kebutuhan_per_hari == null || b.sisa_hk === 0 ? "—" : formatBulat(b.kebutuhan_per_hari)}</td>
              <td className="py-1.5 pl-3">
                <BadgeAchievementKpi badge={b.badge} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Achievement semua motoris; urutan dari server (paling tertinggal dulu). */
export function TabelAchievement({ data }: { data: AchievementKaryawan[] }) {
  const [cari, setCari] = useState("");
  const [filterKolom, setFilterKolom] = useState<ColumnFiltersState>([]);
  const [terbuka, setTerbuka] = useState<ExpandedState>({});

  const kolom = useMemo<ColumnDef<AchievementKaryawan>[]>(
    () => [
      {
        id: "buka",
        cell: ({ row }) => (
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", !row.getIsExpanded() && "-rotate-90")} aria-hidden />
        ),
      },
      {
        accessorKey: "nama",
        header: "Motoris",
        cell: ({ row }) => (
          <div className="min-w-32">
            <div className="font-medium">{row.original.nama}</div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <span className="font-mono">{row.original.id_karyawan}</span>
              {!row.original.ada_rekap && <span>· belum ada rekap</span>}
              {!row.original.ada_target && <span>· target belum diisi</span>}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "badge_keseluruhan",
        header: "Status",
        filterFn: "equalsString",
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <BadgeAchievementKpi badge={row.original.badge_keseluruhan} />
            {row.original.is_override && <Badge variant="outline">Override</Badge>}
          </div>
        ),
      },
      {
        id: "kpi",
        header: "Per KPI",
        cell: ({ row }) => (
          <ul className="flex gap-1" aria-label="Status per KPI">
            {row.original.kpi.map((b) => (
              <li
                key={b.kpi}
                title={`${INFO_KPI[b.kpi].label}: ${formatBulat(b.realisasi)} / ${formatBulat(b.target)} · ${LABEL_BADGE[b.badge]}`}
                className="flex flex-col items-center gap-0.5"
              >
                <span className={cn("h-1.5 w-7 rounded-full", KELAS_BAR[b.badge])} />
                <span className="text-[10px] leading-none text-muted-foreground">{INFO_KPI[b.kpi].label.replace("EC ", "")}</span>
              </li>
            ))}
          </ul>
        ),
      },
      {
        id: "hk",
        header: () => <span className="block text-right">HK</span>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            {row.original.hk_aktual} <span className="text-xs text-muted-foreground">/ {row.original.hk_target}</span>
          </div>
        ),
      },
      {
        accessorKey: "sisa_hk",
        header: () => <span className="block text-right">Sisa HK</span>,
        cell: ({ getValue }) => <div className="text-right tabular-nums">{getValue<number>()}</div>,
      },
    ],
    [],
  );

  // TanStack Table v8 belum kompatibel dengan React Compiler; komponen ini memang tidak di-memo.
  // eslint-disable-next-line react-hooks/incompatible-library
  const tabel = useReactTable({
    data,
    columns: kolom,
    state: { globalFilter: cari, columnFilters: filterKolom, expanded: terbuka },
    onGlobalFilterChange: setCari,
    onColumnFiltersChange: setFilterKolom,
    onExpandedChange: setTerbuka,
    getRowId: (b) => b.karyawan_id,
    getRowCanExpand: () => true,
    globalFilterFn: cariNamaAtauId,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
    // Data diperbarui Realtime: jangan lompat ke halaman 1 / tutup baris setiap refresh.
    autoResetPageIndex: false,
    autoResetExpanded: false,
  });

  const filterBadge = (tabel.getColumn("badge_keseluruhan")?.getFilterValue() as string | undefined) ?? "semua";
  const adaFilter = cari !== "" || filterBadge !== "semua";
  const halaman = tabel.getState().pagination.pageIndex + 1;
  const totalHalaman = Math.max(1, tabel.getPageCount());

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={cari}
            onChange={(e) => {
              setCari(e.target.value);
              tabel.setPageIndex(0);
            }}
            placeholder="Cari nama atau ID…"
            className="h-9 pl-8"
            aria-label="Cari nama atau ID motoris"
          />
        </div>
        <Select
          value={filterBadge}
          onValueChange={(v) => {
            tabel.getColumn("badge_keseluruhan")?.setFilterValue(v === "semua" ? undefined : v);
            tabel.setPageIndex(0);
          }}
        >
          <SelectTrigger className="h-9! w-40" aria-label="Filter status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="semua">Semua status</SelectItem>
            {BADGE_KESELURUHAN.map((b) => (
              <SelectItem key={b} value={b}>
                {LABEL_BADGE[b]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {adaFilter && (
          <Button
            variant="ghost"
            className="h-9"
            onClick={() => {
              setCari("");
              tabel.resetColumnFilters();
            }}
          >
            Reset <X />
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            {tabel.getHeaderGroups().map((grup) => (
              <TableRow key={grup.id}>
                {grup.headers.map((h) => (
                  <TableHead key={h.id} className={cn("whitespace-nowrap", h.column.id === "buka" && "w-8")}>
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {tabel.getRowModel().rows.length ? (
              tabel.getRowModel().rows.map((baris) => (
                <Fragment key={baris.id}>
                  <TableRow
                    className={cn("cursor-pointer", baris.original.status_karyawan === "nonaktif" && "text-muted-foreground")}
                    onClick={baris.getToggleExpandedHandler()}
                    aria-expanded={baris.getIsExpanded()}
                  >
                    {baris.getVisibleCells().map((sel) => (
                      <TableCell key={sel.id}>{flexRender(sel.column.columnDef.cell, sel.getContext())}</TableCell>
                    ))}
                  </TableRow>
                  {baris.getIsExpanded() && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={kolom.length} className="px-4 py-2">
                        <DetailKpi data={baris.original} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={kolom.length} className="h-24 text-center text-muted-foreground">
                  {data.length ? "Tidak ada motoris yang cocok." : "Belum ada target atau rekap di periode aktif."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">{tabel.getFilteredRowModel().rows.length} motoris · klik baris untuk melihat 7 KPI</p>
        <div className="flex items-center gap-2">
          <span className="px-1 whitespace-nowrap">
            Hal. {halaman} / {totalHalaman}
          </span>
          <Button variant="outline" size="icon" className="size-9" onClick={() => tabel.previousPage()} disabled={!tabel.getCanPreviousPage()}>
            <ChevronLeft />
            <span className="sr-only">Halaman sebelumnya</span>
          </Button>
          <Button variant="outline" size="icon" className="size-9" onClick={() => tabel.nextPage()} disabled={!tabel.getCanNextPage()}>
            <ChevronRight />
            <span className="sr-only">Halaman berikutnya</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
