import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BarisRincian, DataRincian } from "@/lib/bon-stok/rincian";
import { formatBulat } from "@/lib/format";

function SelPecah({ nilai }: { nilai: number | null | undefined }) {
  return <TableCell className="text-right tabular-nums">{nilai == null ? "-" : formatBulat(nilai)}</TableCell>;
}

function Bagian({ judul, baris }: { judul: string; baris: BarisRincian[] }) {
  if (!baris.length) return null;
  return (
    <>
      <TableRow className="bg-muted/50 hover:bg-muted/50">
        <TableCell colSpan={8} className="font-semibold">
          {judul}
        </TableCell>
      </TableRow>
      {baris.map((b) => (
        <TableRow key={b.produk_id}>
          <TableCell>
            <div className="font-medium">{b.nama}</div>
            {b.peringatan && <Badge className="mt-1 bg-warning text-warning-foreground">{b.peringatan}</Badge>}
            {b.total < 0 && (
              <Badge variant="destructive" className="mt-1 whitespace-normal">
                Sisa pembawaan melebihi total
              </Badge>
            )}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {formatBulat(b.flat_gudang)}
            {b.label_bon_awal && <div className="text-xs text-muted-foreground">bon awal</div>}
          </TableCell>
          <TableCell className="text-right tabular-nums">{formatBulat(b.penambahan)}</TableCell>
          <TableCell className="text-right tabular-nums">{formatBulat(b.sisa_pembawaan)}</TableCell>
          <TableCell className="text-right font-medium tabular-nums">
            {formatBulat(b.total)}
            {!b.bks && <span className="font-normal text-muted-foreground"> {b.satuan}</span>}
          </TableCell>
          <SelPecah nilai={b.pecah?.bal} />
          <SelPecah nilai={b.pecah?.slop} />
          <SelPecah nilai={b.pecah?.bks} />
        </TableRow>
      ))}
    </>
  );
}

// Tab Rincian /admin/bon-stok: hanya tampilan layar. Angka dihitung di server (src/lib/bon-stok/rincian.ts).
export function TabelRincian({ data }: { data: DataRincian }) {
  if (!data.rokok.length && !data.gonusa.length) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">Belum ada bon atau flat total pada tanggal ini.</CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Total = Flat gudang + Penambahan semua motoris − Sisa Pembawaan. Produk non-flat: kolom Flat gudang berisi Σ bon awal. 1 slop = 10 bks. Jumlah bal = jumlah bal tiap produk, karena isi per
        bal bisa berbeda; sisanya dipecah ke slop dan bks.
      </p>
      <div className="overflow-x-auto rounded-md border">
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead>
              <TableHead className="text-right">Flat gudang</TableHead>
              <TableHead className="text-right">Penambahan</TableHead>
              <TableHead className="text-right">Sisa Pembawaan</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Bal</TableHead>
              <TableHead className="text-right">Slop</TableHead>
              <TableHead className="text-right">Bks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <Bagian judul="Rokok" baris={data.rokok} />
            <Bagian judul="Gonusa" baris={data.gonusa} />
          </TableBody>
          {data.jumlah_rokok && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-semibold">
                  Jumlah rokok (bks)
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatBulat(data.jumlah_rokok.sisa_pembawaan)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatBulat(data.jumlah_rokok.total)}</TableCell>
                <SelPecah nilai={data.jumlah_rokok.pecah?.bal} />
                <SelPecah nilai={data.jumlah_rokok.pecah?.slop} />
                <SelPecah nilai={data.jumlah_rokok.pecah?.bks} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}
