"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNilaiAudit, formatWaktuWib, labelKolom, labelTabel } from "@/lib/audit/label";
import type { DetailAudit, NilaiJson } from "@/lib/validasi/sesi-audit";
import { BadgeAksi } from "./badge-aksi";

export type KeadaanDetail =
  | { id: number; status: "memuat" }
  | { id: number; status: "ok"; data: DetailAudit }
  | { id: number; status: "gagal"; pesan: string };

/** Sheet detail satu catatan audit: kolom berubah (Lama | Baru), alasan, pengubah, waktu. */
export function SheetDetailAudit({ keadaan, onTutup }: { keadaan: KeadaanDetail | null; onTutup: () => void }) {
  const [semuaKolom, setSemuaKolom] = useState(false);

  const d = keadaan?.status === "ok" ? keadaan.data : null;

  return (
    <Sheet open={keadaan !== null} onOpenChange={(b) => !b && onTutup()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {d ? (
              <>
                {labelTabel(d.tabel)} <BadgeAksi aksi={d.aksi} />
              </>
            ) : (
              "Detail audit"
            )}
          </SheetTitle>
          <SheetDescription>{d ? (d.label ?? d.record_id ?? "—") : "Memuat catatan audit…"}</SheetDescription>
        </SheetHeader>

        <div className="space-y-4 px-4 pb-6">
          {keadaan?.status === "memuat" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Memuat…
            </div>
          )}
          {keadaan?.status === "gagal" && (
            <Alert variant="destructive">
              <AlertDescription>{keadaan.pesan}</AlertDescription>
            </Alert>
          )}
          {d && <IsiDetail d={d} semuaKolom={semuaKolom} setSemuaKolom={setSemuaKolom} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function IsiDetail({
  d,
  semuaKolom,
  setSemuaKolom,
}: {
  d: DetailAudit;
  semuaKolom: boolean;
  setSemuaKolom: (b: boolean) => void;
}) {
  const berubah = new Set(d.perubahan.map((p) => p.kolom));
  // Mode "semua kolom" (UPDATE saja): kolom berubah dulu, lalu sisanya.
  const baris: { kolom: string; lama: NilaiJson; baru: NilaiJson; berubah: boolean }[] = d.perubahan.map((p) => ({
    ...p,
    berubah: d.aksi === "UPDATE",
  }));
  if (semuaKolom && d.aksi === "UPDATE") {
    const kunci = Object.keys({ ...(d.data_lama ?? {}), ...(d.data_baru ?? {}) }).filter((k) => !berubah.has(k));
    for (const k of kunci) baris.push({ kolom: k, lama: d.data_lama?.[k] ?? null, baru: d.data_baru?.[k] ?? null, berubah: false });
  }

  const tampilLama = d.aksi !== "INSERT";
  const tampilBaru = d.aksi !== "DELETE";
  const nilai = (kolom: string, v: NilaiJson) => formatNilaiAudit(d.tabel, kolom, v, d.nama_ref);

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Waktu</dt>
        <dd>{formatWaktuWib(d.waktu)}</dd>
        <dt className="text-muted-foreground">Pengubah</dt>
        <dd>{d.nama_pengubah ?? (d.oleh ? d.oleh : "Sistem")}</dd>
        <dt className="text-muted-foreground">Alasan</dt>
        <dd className="whitespace-pre-wrap">{d.alasan ?? "—"}</dd>
        <dt className="text-muted-foreground">ID record</dt>
        <dd className="font-mono text-xs break-all">{d.record_id ?? "—"}</dd>
      </dl>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          {d.aksi === "UPDATE"
            ? `${d.perubahan.length} kolom berubah`
            : d.aksi === "INSERT"
              ? "Data yang ditambahkan"
              : "Data yang dihapus"}
        </h3>
        {d.aksi === "UPDATE" && (
          <div className="flex min-h-11 items-center gap-2">
            <Checkbox id="semua-kolom" checked={semuaKolom} onCheckedChange={(c) => setSemuaKolom(c === true)} />
            <Label htmlFor="semua-kolom" className="text-xs font-normal">
              Tampilkan semua kolom
            </Label>
          </div>
        )}
      </div>

      {baris.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tidak ada data kolom.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-36">Kolom</TableHead>
                {tampilLama && <TableHead>Lama</TableHead>}
                {tampilBaru && <TableHead>Baru</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {baris.map((b) => (
                <TableRow key={b.kolom} className={b.berubah ? "border-l-4 border-l-accent" : undefined}>
                  <TableCell className="align-top text-xs font-medium">{labelKolom(b.kolom)}</TableCell>
                  {tampilLama && (
                    <TableCell className="align-top text-sm break-all whitespace-normal">{nilai(b.kolom, b.lama)}</TableCell>
                  )}
                  {tampilBaru && (
                    <TableCell
                      className={`align-top text-sm break-all whitespace-normal ${b.berubah ? "font-semibold" : ""}`}
                    >
                      {nilai(b.kolom, b.baru)}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
