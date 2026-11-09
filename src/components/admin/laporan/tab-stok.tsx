import Link from "next/link";
import { Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat, formatTanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { KelompokCetakStok } from "@/lib/laporan/cetak-stok";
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

function TabelStok({ judul, baris, bantu, semuaRekap }: { judul: string; baris: BarisStok[]; bantu: boolean; semuaRekap: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{judul}</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table className="text-base">
          <TableHeader>
            <TableRow>
              <TableHead>Brand</TableHead>
              <TableHead className="text-right">Stok awal</TableHead>
              <TableHead className="text-right">Penjualan</TableHead>
              <TableHead className="text-right">Sisa</TableHead>
              <TableHead className="text-right">Sisa pembawaan</TableHead>
              <TableHead className="border-l text-right">Keluar ke motoris</TableHead>
              <TableHead className="text-right">Penjualan rekap</TableHead>
              <TableHead className="text-right">Selisih</TableHead>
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
                  <div className="text-sm text-muted-foreground">
                    {b.flat_total != null
                      ? `Flat total ${formatBulat(b.flat_total)}`
                      : b.flat
                        ? `Flat ${b.qty_per_motoris} × ${b.jumlah_motoris} motoris`
                        : `Bon ${formatBulat(b.bon_awal)} + tambah ${formatBulat(b.penambahan)}`}
                    {b.nplus > 0 && ` · N+ ${b.nplus}`} · {b.satuan}
                  </div>
                  {b.peringatan && <Badge className="mt-1 whitespace-normal bg-warning text-warning-foreground">{b.peringatan}</Badge>}
                  {b.penjualan < 0 && <Badge variant="destructive" className="mt-1 whitespace-normal">Penjualan minus</Badge>}
                  {semuaRekap && b.selisih_penjualan > 0 && (
                    <p className="mt-1 max-w-72 text-sm text-muted-foreground">
                      Stok flat belum keluar/dikembalikan sebanyak {formatBulat(b.selisih_penjualan)} — isi Sisa Pembawaan bila barang kembali ke gudang
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-right text-lg tabular-nums">{formatBulat(b.stok_awal)}</TableCell>
                <TableCell className={cn("text-right text-lg tabular-nums", b.penjualan < 0 && "font-semibold text-destructive")}>{formatBulat(b.penjualan)}</TableCell>
                <TableCell className={cn("text-right text-lg tabular-nums", b.sisa < 0 && "font-semibold text-destructive")}>{formatBulat(b.sisa)}</TableCell>
                <TableCell className="text-right text-lg tabular-nums">{formatBulat(b.sisa_pembawaan)}</TableCell>
                <TableCell className="border-l text-right tabular-nums">{formatBulat(b.keluar_ke_motoris)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatBulat(b.penjualan_rekap)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {b.selisih_penjualan > 0 && "+"}
                  {formatBulat(b.selisih_penjualan)}
                </TableCell>
                {bantu && (
                  <>
                    <TableCell className="border-l">
                      <Pecah p={b.bawaan_pecah} />
                    </TableCell>
                    <TableCell>
                      <Pecah p={b.sisa_pecah} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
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

export function TabStok({ data, kelompok }: { data: DataCetakStok; kelompok: KelompokCetakStok }) {
  const { rokok, penambahan, gonusa } = kelompok;
  const kosong = !rokok.length && !penambahan.length && !gonusa.length;
  const { sudah, total, belum } = data.rekap_motoris;
  const semuaRekap = belum.length === 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base text-muted-foreground">
          Stok Awal: produk flat = flat total; bila flat total kosong = flat per motoris × jumlah motoris yang di-generate (sementara). Non-flat atau tanpa bon awal:
          bon awal + penambahan. Sisa = sisa stok motoris yang sudah rekap (yang belum dihitung 0). Penjualan = Stok Awal − Sisa − Sisa Pembawaan. Keterangan dan kolom di kanan Sisa pembawaan hanya tampilan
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
      {total > 0 && (
        <div className="rounded-md border p-3 text-base">
          <span className="font-medium">
            {sudah} dari {total} motoris sudah rekap
          </span>
          {!semuaRekap && <p className="text-sm text-muted-foreground">Belum rekap: {belum.map((m) => m.nama).join(", ")}</p>}
        </div>
      )}
      {kosong ? (
        <p className="rounded-md border p-6 text-center text-base text-muted-foreground">Belum ada bon stok pada {formatTanggal(data.tanggal)}.</p>
      ) : (
        <>
          {rokok.length > 0 && <TabelStok judul="Rokok (bks)" baris={rokok} bantu semuaRekap={semuaRekap} />}
          {penambahan.length > 0 && <TabelStok judul="Penambahan non flat" baris={penambahan} bantu semuaRekap={semuaRekap} />}
          {gonusa.length > 0 && <TabelStok judul="Gonusa" baris={gonusa} bantu={false} semuaRekap={semuaRekap} />}
        </>
      )}
    </div>
  );
}
