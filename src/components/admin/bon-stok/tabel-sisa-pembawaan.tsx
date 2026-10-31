"use client";

import { useState, useTransition } from "react";
import { Loader2, Save, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { simpanSisaPembawaan } from "@/app/admin/bon-stok/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat } from "@/lib/format";
import {
  LABEL_KATEGORI,
  periksaQty,
  saringQty,
  teksKeQty,
  type BarisBonAwal,
  type BarisBonHarian,
  type BarisProdukBon,
  type BarisStok,
} from "@/lib/validasi/bon-stok";

type Props = {
  tanggal: string;
  libur: boolean;
  produk: BarisProdukBon[];
  stok: BarisStok[];
  bonAwal: BarisBonAwal[];
  bonHarian: BarisBonHarian[];
};

export function TabelSisaPembawaan({ tanggal, libur, produk, stok, bonAwal, bonHarian }: Props) {
  const petaBon = new Map(bonHarian.map((b) => [b.produk_id, b]));
  const daftar = produk.filter((p) => petaBon.has(p.id));
  const [isian, setIsian] = useState<Record<string, string>>(() =>
    Object.fromEntries(bonHarian.map((b) => [b.produk_id, String(b.sisa_pembawaan)])),
  );
  const [sedangProses, mulai] = useTransition();

  const baris = daftar.map((p) => {
    const bon = petaBon.get(p.id)!;
    const stokProduk = stok.filter((s) => s.produk_id === p.id);
    const teks = isian[p.id] ?? String(bon.sisa_pembawaan);
    const nilai = teksKeQty(teks);
    const galat = nilai === null ? null : periksaQty(nilai);
    return {
      produk: p,
      bon,
      teks,
      nilai: nilai ?? 0,
      galat,
      penerima: bonAwal.filter((x) => x.produk_id === p.id).length,
      totalBonAwal: stokProduk.reduce((n, s) => n + s.bon_awal, 0),
      berubah: (nilai ?? 0) !== bon.sisa_pembawaan,
    };
  });
  const diubah = baris.filter((b) => b.berubah);
  const adaGalat = diubah.some((b) => b.galat);

  function simpan() {
    if (!diubah.length) return;
    if (adaGalat) {
      toast.error("Ada isian yang tidak valid. Perbaiki dulu sebelum menyimpan.");
      return;
    }
    mulai(async () => {
      const hasil = await simpanSisaPembawaan({
        tanggal,
        items: diubah.map((b) => ({ produk_id: b.produk.id, qty: b.nilai })),
      });
      if (!hasil.ok) toast.error(hasil.pesan, { duration: 10000 });
      else toast.success(hasil.pesan);
    });
  }

  if (!daftar.length) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Belum ada bon awal pada tanggal ini. Sisa pembawaan diisi setelah bon awal di-generate.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted-foreground">
          Kelebihan stok yang dikembalikan ke gudang (mis. stok flat motoris yang tidak masuk). Diisi manual per produk.
        </p>
        {diubah.length > 0 && (
          <Button
            variant="outline"
            className="h-9"
            onClick={() => setIsian(Object.fromEntries(bonHarian.map((b) => [b.produk_id, String(b.sisa_pembawaan)])))}
            disabled={sedangProses}
          >
            <Undo2 /> Batalkan
          </Button>
        )}
        <Button className="h-9" onClick={simpan} disabled={libur || sedangProses || !diubah.length || adaGalat}>
          {sedangProses ? <Loader2 className="animate-spin" /> : <Save />}
          Simpan{diubah.length ? ` (${diubah.length})` : ""}
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead>
              <TableHead className="text-right">Per motoris</TableHead>
              <TableHead className="text-right">Penerima</TableHead>
              <TableHead className="text-right">Total bon awal</TableHead>
              <TableHead className="w-32">Sisa pembawaan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {baris.map((b) => (
              <TableRow key={b.produk.id} data-state={b.berubah ? "selected" : undefined}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{b.produk.nama}</span>
                    {b.produk.is_flat && <Badge variant="outline">Flat</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {LABEL_KATEGORI[b.produk.kategori]} · {b.produk.satuan}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatBulat(b.bon.qty_per_motoris)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatBulat(b.penerima)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatBulat(b.totalBonAwal)}</TableCell>
                <TableCell>
                  <Input
                    inputMode="numeric"
                    value={b.teks}
                    onChange={(e) => setIsian((s) => ({ ...s, [b.produk.id]: saringQty(e.target.value) }))}
                    placeholder="0"
                    aria-label={`Sisa pembawaan ${b.produk.nama}`}
                    aria-invalid={!!b.galat}
                    className="h-9 w-24 text-right tabular-nums"
                    disabled={libur}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
