"use client";

import { useState, useTransition } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { ubahFlatTotal } from "@/app/admin/bon-stok/actions";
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
  type BarisBonHarian,
  type BarisProdukBon,
  type BarisStok,
} from "@/lib/validasi/bon-stok";
import type { BarisStok as BarisCetakStok, DataCetakStok } from "@/lib/validasi/laporan";

type Props = {
  tanggal: string;
  libur: boolean;
  produk: (BarisProdukBon & { is_active: boolean })[];
  stok: BarisStok[];
  bonHarian: BarisBonHarian[];
  cetak: DataCetakStok | null;
};

export function TabelFlatTotal({ tanggal, libur, produk, stok, bonHarian, cetak }: Props) {
  const petaBon = new Map(bonHarian.map((b) => [b.produk_id, b]));
  const petaCetak = new Map([...(cetak?.rokok ?? []), ...(cetak?.gonusa ?? [])].map((b) => [b.produk_id, b]));
  const daftar = produk.filter((p) => p.is_flat && (p.is_active || petaBon.get(p.id)?.flat_total != null));

  if (!daftar.length) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">Belum ada produk flat.</CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Angka total yang keluar dari gudang pada tanggal ini, per produk flat. Kosongkan untuk kembali ke aturan lama (flat per motoris × jumlah motoris yang
        di-generate). Perubahan tercatat di audit.
      </p>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead>
              <TableHead className="text-right">Bawaan</TableHead>
              <TableHead className="w-48">Flat total</TableHead>
              <TableHead className="text-right">Keluar ke motoris</TableHead>
              <TableHead className="text-right">Sisa di PGL</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {daftar.map((p) => {
              const nilai = petaBon.get(p.id)?.flat_total ?? null;
              const keluar = stok.filter((s) => s.produk_id === p.id).reduce((n, s) => n + s.bon_awal + s.penambahan, 0);
              // Kunci memuat nilai tersimpan: isian baris ini kembali ke data server setelah simpan, baris lain tidak terganggu.
              return <BarisFlat key={`${p.id}:${nilai}`} tanggal={tanggal} libur={libur} produk={p} nilai={nilai} keluar={keluar} cetak={petaCetak.get(p.id)} />;
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function BarisFlat({
  tanggal,
  libur,
  produk,
  nilai,
  keluar,
  cetak,
}: {
  tanggal: string;
  libur: boolean;
  produk: BarisProdukBon;
  nilai: number | null;
  keluar: number;
  cetak: BarisCetakStok | undefined;
}) {
  const teksAwal = nilai != null ? String(nilai) : "";
  const [teks, setTeks] = useState(teksAwal);
  const [sedangProses, mulai] = useTransition();
  const baru = teksKeQty(teks);
  const galat = baru === null ? null : periksaQty(baru);
  const berubah = teks !== teksAwal;

  function simpan() {
    if (galat) {
      toast.error(`Flat total ${produk.nama}: ${galat.toLowerCase()}.`);
      return;
    }
    mulai(async () => {
      const hasil = await ubahFlatTotal({ tanggal, produk_id: produk.id, flat_total: baru });
      if (!hasil.ok) toast.error(hasil.pesan, { duration: 10000 });
      else toast.success(hasil.pesan);
    });
  }

  const lebih = cetak?.lebih_flat_total ?? 0;
  return (
    <TableRow data-state={berubah ? "selected" : undefined}>
      <TableCell>
        <div className="font-medium">{produk.nama}</div>
        <div className="text-xs text-muted-foreground">
          {LABEL_KATEGORI[produk.kategori]} · {produk.satuan}
        </div>
      </TableCell>
      <TableCell className="text-right tabular-nums">{produk.flat_total_gudang != null ? formatBulat(produk.flat_total_gudang) : "—"}</TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <Input
            inputMode="numeric"
            value={teks}
            onChange={(e) => setTeks(saringQty(e.target.value))}
            placeholder="—"
            aria-label={`Flat total ${produk.nama}`}
            aria-invalid={!!galat}
            title={galat ?? undefined}
            className="h-9 w-24 text-right tabular-nums"
            disabled={libur || sedangProses}
          />
          {berubah && (
            <Button size="sm" className="h-9" onClick={simpan} disabled={libur || sedangProses || !!galat}>
              {sedangProses ? <Loader2 className="animate-spin" /> : <Save />}
              Simpan
            </Button>
          )}
        </div>
      </TableCell>
      <TableCell className="text-right tabular-nums">{formatBulat(keluar)}</TableCell>
      <TableCell className="text-right tabular-nums">
        {cetak?.sisa_di_pgl != null ? formatBulat(cetak.sisa_di_pgl) : "—"}
        {lebih > 0 && (
          <div>
            <Badge className="mt-1 bg-warning text-warning-foreground">Lebih {formatBulat(lebih)}</Badge>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
