"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { generateBonAwal } from "@/app/admin/bon-stok/actions";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat, formatTanggal } from "@/lib/format";
import {
  LABEL_KATEGORI,
  periksaQty,
  saringQty,
  teksKeQty,
  type BarisMotorisBon,
  type BarisBonAwal,
  type BarisProdukBon,
  type KategoriProduk,
} from "@/lib/validasi/bon-stok";

type Props = {
  tanggal: string;
  libur: boolean;
  produk: BarisProdukBon[];
  motoris: BarisMotorisBon[];
  bonAwal: BarisBonAwal[];
};

type IsianProduk = { pilih: boolean; qty: string };

function qtyAwal(p: BarisProdukBon): string {
  return p.is_flat && p.flat_per_motoris != null ? String(p.flat_per_motoris) : "";
}

export function FormGenerateBon({ tanggal, libur, produk, motoris, bonAwal }: Props) {
  const [isian, setIsian] = useState<Record<string, IsianProduk>>(() =>
    Object.fromEntries(produk.map((p) => [p.id, { pilih: false, qty: qtyAwal(p) }])),
  );
  const [penerima, setPenerima] = useState<Set<string>>(() => new Set(motoris.map((m) => m.id)));
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [sedangProses, mulai] = useTransition();

  // Pasangan karyawan-produk yang sudah punya bon awal tanggal ini → akan dilewati.
  // Penambahan di luar bon awal tidak menghalangi generate.
  const sudahAda = useMemo(() => new Set(bonAwal.map((b) => `${b.karyawan_id}:${b.produk_id}`)), [bonAwal]);

  const jumlahPenerima = penerima.size;
  const baris = produk.map((p) => {
    const i = isian[p.id] ?? { pilih: false, qty: "" };
    const qty = teksKeQty(i.qty);
    const galat = i.pilih ? (qty === null ? "Isi jumlah" : periksaQty(qty)) : null;
    let dilewati = 0;
    if (i.pilih) for (const k of penerima) if (sudahAda.has(`${k}:${p.id}`)) dilewati++;
    return { produk: p, isian: i, qty: qty ?? 0, galat, dilewati };
  });
  const dipilih = baris.filter((b) => b.isian.pilih);
  const adaGalat = dipilih.some((b) => b.galat);
  const totalDilewati = dipilih.reduce((n, b) => n + b.dilewati, 0);

  function ubah(id: string, ubahan: Partial<IsianProduk>) {
    setIsian((s) => ({ ...s, [id]: { ...(s[id] ?? { pilih: false, qty: "" }), ...ubahan } }));
  }

  function pilihKategori(kategori: KategoriProduk, pilih: boolean) {
    setIsian((s) => {
      const baru = { ...s };
      for (const p of produk) if (p.kategori === kategori) baru[p.id] = { ...(s[p.id] ?? { qty: "" }), pilih } as IsianProduk;
      return baru;
    });
  }

  function ubahPenerima(id: string, pilih: boolean) {
    setPenerima((s) => {
      const baru = new Set(s);
      if (pilih) baru.add(id);
      else baru.delete(id);
      return baru;
    });
  }

  function bukaKonfirmasi() {
    if (!dipilih.length) return toast.error("Pilih minimal satu produk.");
    if (!jumlahPenerima) return toast.error("Pilih minimal satu motoris penerima.");
    if (adaGalat) return toast.error("Ada jumlah yang belum diisi atau tidak valid (ditandai merah).");
    setKonfirmasi(true);
  }

  function generate() {
    mulai(async () => {
      const hasil = await generateBonAwal({
        tanggal,
        items: dipilih.map((b) => ({ produk_id: b.produk.id, qty: b.qty })),
        karyawan_ids: [...penerima],
      });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      setKonfirmasi(false);
    });
  }

  const kategori: KategoriProduk[] = ["rokok", "gonusa"];

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
      <Card>
        <CardHeader>
          <CardTitle>Produk yang dibon</CardTitle>
          <CardDescription>
            Jumlah per motoris. Produk flat terisi otomatis dari flat per motoris (boleh diubah). Total keluar = jumlah per orang × {jumlahPenerima} penerima.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {kategori.map((kat) => {
            const daftar = baris.filter((b) => b.produk.kategori === kat);
            if (!daftar.length) return null;
            const semua = daftar.every((b) => b.isian.pilih);
            return (
              <div key={kat} className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={semua ? true : daftar.some((b) => b.isian.pilih) ? "indeterminate" : false}
                          onCheckedChange={(c) => pilihKategori(kat, c === true)}
                          aria-label={`Pilih semua ${LABEL_KATEGORI[kat]}`}
                          disabled={libur}
                        />
                      </TableHead>
                      <TableHead>{LABEL_KATEGORI[kat]}</TableHead>
                      <TableHead className="w-32">Per motoris</TableHead>
                      <TableHead className="w-32 text-right">Total keluar</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {daftar.map((b) => (
                      <TableRow key={b.produk.id} data-state={b.isian.pilih ? "selected" : undefined}>
                        <TableCell>
                          <Checkbox
                            checked={b.isian.pilih}
                            onCheckedChange={(c) => ubah(b.produk.id, { pilih: c === true })}
                            aria-label={`Pilih ${b.produk.nama}`}
                            disabled={libur}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{b.produk.nama}</span>
                            <span className="text-xs text-muted-foreground">{b.produk.satuan}</span>
                            {b.produk.is_flat && <Badge variant="outline">Flat</Badge>}
                            {b.dilewati > 0 && (
                              <Badge variant="secondary" title="Penerima yang sudah punya bon awal produk ini dilewati, tidak ditimpa.">
                                {b.dilewati} sudah ada
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Input
                            inputMode="numeric"
                            value={b.isian.qty}
                            onChange={(e) => ubah(b.produk.id, { qty: saringQty(e.target.value), pilih: true })}
                            aria-label={`Jumlah ${b.produk.nama} per motoris`}
                            aria-invalid={!!b.galat}
                            title={b.galat ?? undefined}
                            className="h-9 w-24 text-right tabular-nums"
                            disabled={libur}
                          />
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {b.isian.pilih && !b.galat ? formatBulat(b.qty * jumlahPenerima) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card className="self-start">
        <CardHeader>
          <CardTitle>Penerima</CardTitle>
          <CardDescription>
            {jumlahPenerima} dari {motoris.length} motoris aktif
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPenerima(new Set(motoris.map((m) => m.id)))} disabled={libur}>
              Pilih semua
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPenerima(new Set())} disabled={libur}>
              Kosongkan
            </Button>
          </div>
          <ul className="max-h-80 space-y-1 overflow-y-auto">
            {motoris.map((m) => (
              <li key={m.id}>
                <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-muted">
                  <Checkbox checked={penerima.has(m.id)} onCheckedChange={(c) => ubahPenerima(m.id, c === true)} disabled={libur} />
                  <span className="flex-1">{m.nama}</span>
                  <span className="text-xs text-muted-foreground">{m.id_karyawan}</span>
                </label>
              </li>
            ))}
            {!motoris.length && <li className="text-sm text-muted-foreground">Belum ada motoris aktif.</li>}
          </ul>
          <Button className="w-full" onClick={bukaKonfirmasi} disabled={libur || sedangProses || !dipilih.length || !jumlahPenerima}>
            <PackagePlus /> Generate bon awal
          </Button>
        </CardContent>
      </Card>

      <AlertDialog open={konfirmasi} onOpenChange={(b) => !b && !sedangProses && setKonfirmasi(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Generate bon awal {formatTanggal(tanggal)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {dipilih.length} produk untuk {jumlahPenerima} motoris.
              {totalDilewati > 0 && ` ${totalDilewati} bon awal yang sudah ada akan dilewati (tidak ditimpa).`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
            {dipilih.map((b) => (
              <li key={b.produk.id} className="flex justify-between gap-2">
                <span>{b.produk.nama}</span>
                <span className="tabular-nums text-muted-foreground">
                  {formatBulat(b.qty)} × {jumlahPenerima} = <span className="font-medium text-foreground">{formatBulat(b.qty * jumlahPenerima)}</span>
                </span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
            <Button onClick={generate} disabled={sedangProses}>
              {sedangProses && <Loader2 className="animate-spin" />}
              Generate
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
