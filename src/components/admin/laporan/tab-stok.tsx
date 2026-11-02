import Link from "next/link";
import { Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat, formatTanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BarisStok, DataCetakStok } from "@/lib/validasi/laporan";

function Pecah({ p }: { p: BarisStok["bawaan_pecah"] }) {
  if (!p) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="tabular-nums">
      {p.bal != null && `${p.bal} bal `}
      {p.slop} slop {p.bks} bks
    </span>
  );
}

function TabelStok({ judul, baris, bantu }: { judul: string; baris: BarisStok[]; bantu: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{judul}</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Brand</TableHead>
              <TableHead className="text-right">Stok awal</TableHead>
              <TableHead className="text-right">Penjualan</TableHead>
              <TableHead className="text-right">Sisa</TableHead>
              <TableHead className="text-right">Sisa pembawaan</TableHead>
              {bantu && (
                <>
                  <TableHead className="border-l">Bawaan (bal/slop/bks)</TableHead>
                  <TableHead>Sisa closing</TableHead>
                  <TableHead className="text-right">Σ bon awal (flat)</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {baris.map((b) => (
              <TableRow key={b.produk_id}>
                <TableCell>
                  <div className="font-medium">{b.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {b.flat_total != null
                      ? `Flat total ${formatBulat(b.flat_total)} · keluar ke motoris ${formatBulat(b.keluar_ke_motoris ?? 0)} · sisa di PGL ${formatBulat(b.sisa_di_pgl ?? 0)}`
                      : b.flat
                        ? `Flat ${b.qty_per_motoris} × ${b.jumlah_motoris} motoris`
                        : `Bon ${formatBulat(b.bon_awal)} + tambah ${formatBulat(b.penambahan)}`}
                    {b.nplus > 0 && ` · N+ ${b.nplus}`} · {b.satuan}
                  </div>
                  {(b.lebih_flat_total ?? 0) > 0 && (
                    <Badge className="mt-1 whitespace-normal bg-warning text-warning-foreground">
                      Lebih dari flat total: {formatBulat(b.lebih_flat_total ?? 0)} {b.satuan} (ambilan tambahan dari gudang)
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatBulat(b.stok_awal)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatBulat(b.penjualan)}</TableCell>
                <TableCell className={cn("text-right tabular-nums", b.sisa < 0 && "font-semibold text-destructive")}>{formatBulat(b.sisa)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatBulat(b.sisa_pembawaan)}</TableCell>
                {bantu && (
                  <>
                    <TableCell className="border-l text-sm">
                      <Pecah p={b.bawaan_pecah} />
                    </TableCell>
                    <TableCell className="text-sm">
                      <Pecah p={b.sisa_pecah} />
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {b.flat && b.flat_total == null ? (
                        <>
                          {formatBulat(b.bon_awal)}
                          {b.selisih_bon_awal ? (
                            <Badge variant="outline" className="ml-1.5">
                              selisih {formatBulat(b.selisih_bon_awal)}
                            </Badge>
                          ) : null}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function TabStok({ data }: { data: DataCetakStok }) {
  const kosong = !data.rokok.length && !data.gonusa.length && !data.tanpa_bon_awal.length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Flat total terisi: Stok Awal = flat total, atau bon awal + penambahan bila lebih besar. Flat lain: Stok Awal = flat per motoris × jumlah motoris yang
          di-generate (penambahan tidak dihitung). Non-flat: bon awal + penambahan. Penjualan = terjual + N+. Keterangan flat total dan kolom kanan hanya tampilan
          bantu, tidak dicetak.
        </p>
        {!kosong && (
          <Button asChild size="sm">
            <Link href={`/cetak/stok?tanggal=${data.tanggal}&cetak=1`} target="_blank">
              <Printer /> Cetak stok
            </Link>
          </Button>
        )}
      </div>
      {kosong ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">Belum ada bon stok pada {formatTanggal(data.tanggal)}.</p>
      ) : (
        <>
          {data.rokok.length > 0 && <TabelStok judul="Rokok (bks)" baris={data.rokok} bantu />}
          {data.gonusa.length > 0 && <TabelStok judul="Kopi / Gonusa" baris={data.gonusa} bantu={false} />}
          {data.tanpa_bon_awal.length > 0 && <TabelStok judul="Produk tanpa bon awal (hanya penambahan)" baris={data.tanpa_bon_awal} bantu />}
        </>
      )}
    </div>
  );
}
