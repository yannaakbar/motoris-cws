import Link from "next/link";
import { Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BarisRincian, DataRincian } from "@/lib/bon-stok/rincian";
import { formatBulat } from "@/lib/format";

function SelAngka({ nilai, tebal }: { nilai: number | null | undefined; tebal?: boolean }) {
  return <TableCell className={tebal ? "text-right font-semibold tabular-nums" : "text-right tabular-nums"}>{nilai == null ? "-" : formatBulat(nilai)}</TableCell>;
}

function Bagian({ judul, baris }: { judul: string; baris: BarisRincian[] }) {
  if (!baris.length) return null;
  return (
    <>
      <TableRow className="bg-muted/50 hover:bg-muted/50">
        <TableCell colSpan={10} className="font-semibold">
          {judul}
        </TableCell>
      </TableRow>
      {baris.map((b) => (
        <TableRow key={b.produk_id}>
          <TableCell>
            <div className="font-medium">{b.nama}</div>
            {b.peringatan && <Badge className="mt-1 bg-warning text-warning-foreground">{b.peringatan}</Badge>}
            {b.sisa_melebihi_flat && (
              <Badge variant="destructive" className="mt-1 whitespace-normal">
                Sisa pembawaan melebihi flat gudang — periksa input
              </Badge>
            )}
          </TableCell>
          <TableCell className="text-right text-muted-foreground tabular-nums">{b.flat_gudang == null ? "-" : formatBulat(b.flat_gudang)}</TableCell>
          <SelAngka nilai={b.bon_awal} />
          <SelAngka nilai={b.penambahan} />
          <TableCell className="text-right font-medium tabular-nums">
            {formatBulat(b.total_bon)}
            {!b.bks && <span className="font-normal text-muted-foreground"> {b.satuan}</span>}
          </TableCell>
          <SelAngka nilai={b.sisa_pembawaan} />
          <TableCell className="text-right tabular-nums">
            {b.minta_gudang == null ? (
              "-"
            ) : b.minta_gudang > 0 ? (
              <Badge className="bg-accent text-accent-foreground tabular-nums">{formatBulat(b.minta_gudang)}</Badge>
            ) : (
              "0"
            )}
          </TableCell>
          <SelAngka nilai={b.pecah?.bal} />
          <SelAngka nilai={b.pecah?.slop} />
          <SelAngka nilai={b.pecah?.bks} />
        </TableRow>
      ))}
    </>
  );
}

// Tab Rincian /admin/bon-stok: hanya tampilan layar. Angka dihitung di server (src/lib/bon-stok/rincian.ts).
export function TabelRincian({ data, tanggal }: { data: DataRincian; tanggal: string }) {
  if (!data.rokok.length && !data.gonusa.length) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">Belum ada bon atau flat total pada tanggal ini.</CardContent>
      </Card>
    );
  }

  const j = data.jumlah_rokok;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 basis-80 text-sm text-muted-foreground">
          Total bon = Bon awal + Penambahan. Minta ke gudang = Total bon − (Flat gudang − Sisa Pembawaan) bila positif, maksimal Total bon. Produk non-flat: seluruh Total bon diminta ke gudang. Flat gudang hanya pembanding. 1 slop = 10 bks.
          Jumlah bal = jumlah bal tiap produk, karena isi per bal bisa berbeda; sisanya dipecah ke slop dan bks.
        </p>
        {data.rokok.some((b) => b.total_bon > 0) && (
          <Button asChild size="sm">
            <Link href={`/cetak/rincian?tanggal=${tanggal}&cetak=1`} target="_blank">
              <Printer /> Cetak
            </Link>
          </Button>
        )}
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead>
              <TableHead className="text-right">Flat gudang</TableHead>
              <TableHead className="text-right">Bon awal</TableHead>
              <TableHead className="text-right">Penambahan</TableHead>
              <TableHead className="text-right">Total bon</TableHead>
              <TableHead className="text-right">Sisa Pembawaan</TableHead>
              <TableHead className="text-right">Minta ke gudang</TableHead>
              <TableHead className="text-right">Bal</TableHead>
              <TableHead className="text-right">Slop</TableHead>
              <TableHead className="text-right">Bks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <Bagian judul="Rokok" baris={data.rokok} />
            <Bagian judul="Gonusa" baris={data.gonusa} />
          </TableBody>
          {j && (
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold">Jumlah rokok (bks)</TableCell>
                <SelAngka nilai={j.flat_gudang} tebal />
                <SelAngka nilai={j.bon_awal} tebal />
                <SelAngka nilai={j.penambahan} tebal />
                <SelAngka nilai={j.total_bon} tebal />
                <SelAngka nilai={j.sisa_pembawaan} tebal />
                <SelAngka nilai={j.minta_gudang} tebal />
                <SelAngka nilai={j.pecah?.bal} tebal />
                <SelAngka nilai={j.pecah?.slop} tebal />
                <SelAngka nilai={j.pecah?.bks} tebal />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}
