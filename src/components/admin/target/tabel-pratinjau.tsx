"use client";

import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatAngka } from "@/lib/format";
import { INFO_KPI, KODE_KPI, type BarisPratinjau, type StatusPratinjau } from "@/lib/validasi/target";

const LABEL: Record<StatusPratinjau, string> = {
  baru: "Baru",
  ubah: "Ditimpa",
  sama: "Sama",
  dilewati: "Dilewati",
  gagal: "Gagal",
};

function BadgePratinjau({ status }: { status: StatusPratinjau }) {
  if (status === "baru") return <Badge className="bg-success text-success-foreground">{LABEL[status]}</Badge>;
  if (status === "ubah") return <Badge className="bg-warning text-warning-foreground">{LABEL[status]}</Badge>;
  if (status === "gagal") return <Badge variant="destructive">{LABEL[status]}</Badge>;
  return (
    <Badge variant="secondary" className="text-muted-foreground">
      {LABEL[status]}
    </Badge>
  );
}

export function RingkasanPratinjau({ baris }: { baris: BarisPratinjau[] }) {
  const jumlah = (s: StatusPratinjau) => baris.filter((b) => b.status === s).length;
  const urutan: StatusPratinjau[] = ["baru", "ubah", "sama", "dilewati", "gagal"];
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{baris.length} baris:</span>
      {urutan
        .filter((s) => jumlah(s))
        .map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <BadgePratinjau status={s} />
            <span className="tabular-nums">{jumlah(s)}</span>
          </span>
        ))}
    </div>
  );
}

export function TabelPratinjau({ baris, denganNomor }: { baris: BarisPratinjau[]; denganNomor?: boolean }) {
  return (
    <div className="max-h-80 overflow-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {denganNomor && <TableHead className="w-12">Baris</TableHead>}
            <TableHead>Motoris</TableHead>
            {KODE_KPI.map((k) => (
              <TableHead key={k} className="text-right whitespace-nowrap">
                {INFO_KPI[k].label}
              </TableHead>
            ))}
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {baris.length ? (
            baris.map((b) => (
              <TableRow key={b.kunci} className={b.status === "gagal" ? "bg-destructive/5" : undefined}>
                {denganNomor && <TableCell className="tabular-nums text-muted-foreground">{b.baris_ke}</TableCell>}
                <TableCell>
                  <span className="block font-medium">{b.nama ?? "—"}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{b.id_karyawan}</span>
                </TableCell>
                {KODE_KPI.map((k) => (
                  <TableCell key={k} className="text-right tabular-nums">
                    {b.nilai ? formatAngka(b.nilai[k]) : "—"}
                  </TableCell>
                ))}
                <TableCell className="min-w-32">
                  <BadgePratinjau status={b.status} />
                  {b.keterangan && <span className="mt-1 block text-xs text-muted-foreground">{b.keterangan}</span>}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={KODE_KPI.length + (denganNomor ? 3 : 2)} className="h-16 text-center text-muted-foreground">
                Tidak ada target di periode sumber.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
