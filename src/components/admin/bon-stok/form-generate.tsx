"use client";

import { useMemo, useRef, useState, useTransition } from "react";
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
  type BarisBonHarian,
  type BarisProdukBon,
  type KategoriProduk,
} from "@/lib/validasi/bon-stok";

type Props = {
  tanggal: string;
  hariIni: string;
  libur: boolean;
  produk: BarisProdukBon[];
  motoris: BarisMotorisBon[];
  bonAwal: BarisBonAwal[];
  bonHarian: BarisBonHarian[];
};

type IsianProduk = { pilih: boolean; qty: string; flat: string };

function qtyAwal(p: BarisProdukBon): string {
  return p.is_flat && p.flat_per_motoris != null ? String(p.flat_per_motoris) : "";
}

/** Flat total awal: nilai hari itu bila barisnya sudah ada (kosong tetap kosong), selain itu bawaan produk. */
function flatAwal(p: BarisProdukBon, harian: BarisBonHarian | undefined): string {
  if (!p.is_flat) return "";
  const nilai = harian ? harian.flat_total : p.flat_total_gudang;
  return nilai != null ? String(nilai) : "";
}

/** Produk flat yang sudah di-setting otomatis tercentang; jatah 0 tanpa flat gudang hanya akan membuat bon awal 0. */
function terpilihAwal(p: BarisProdukBon, flat: string): boolean {
  return p.is_flat && ((p.flat_per_motoris ?? 0) > 0 || flat !== "");
}

export function FormGenerateBon({ tanggal, hariIni, libur, produk, motoris, bonAwal, bonHarian }: Props) {
  const flatDari = useMemo(() => {
    const harian = new Map(bonHarian.map((b) => [b.produk_id, b]));
    return new Map(produk.map((p) => [p.id, flatAwal(p, harian.get(p.id))]));
  }, [produk, bonHarian]);
  const adaBaris = useMemo(() => new Set(bonHarian.map((b) => b.produk_id)), [bonHarian]);
  const [isian, setIsian] = useState<Record<string, IsianProduk>>(() =>
    Object.fromEntries(
      produk.map((p) => {
        const flat = flatDari.get(p.id) ?? "";
        return [p.id, { pilih: terpilihAwal(p, flat), qty: qtyAwal(p), flat }];
      }),
    ),
  );
  const [penerima, setPenerima] = useState<Set<string>>(() => new Set(motoris.map((m) => m.id)));
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [sedangProses, mulai] = useTransition();

  // Pasangan karyawan-produk yang sudah punya bon awal tanggal ini → akan dilewati.
  // Penambahan di luar bon awal tidak menghalangi generate.
  const sudahAda = useMemo(() => new Set(bonAwal.map((b) => `${b.karyawan_id}:${b.produk_id}`)), [bonAwal]);

  const jumlahPenerima = penerima.size;
  const baris = produk.map((p) => {
    const i = isian[p.id] ?? { pilih: false, qty: "", flat: "" };
    const qty = teksKeQty(i.qty);
    const flat = teksKeQty(i.flat);
    const galatFlat = i.pilih && flat !== null ? periksaQty(flat) : null;
    // Produk flat boleh tanpa jumlah per motoris (0) bila flat total diisi (keputusan No. 32).
    const galat = i.pilih ? (qty === null ? (flat === null ? "Isi jumlah" : null) : periksaQty(qty)) : null;
    const tanpaBonAwal = flat !== null && (qty ?? 0) === 0;
    let dilewati = 0;
    if (i.pilih && !tanpaBonAwal) for (const k of penerima) if (sudahAda.has(`${k}:${p.id}`)) dilewati++;
    const flatBerubah = i.flat !== (flatDari.get(p.id) ?? "");
    // Masih ada yang akan tersimpan: bon awal baru, baris flat total baru, atau flat total diubah.
    const adaBaru = i.pilih && (flatBerubah || (tanpaBonAwal ? !adaBaris.has(p.id) : jumlahPenerima > dilewati));
    const belumSetting = p.is_flat && !i.pilih && !terpilihAwal(p, i.flat);
    return { produk: p, isian: i, qty: qty ?? 0, flat, galat, galatFlat, dilewati, flatBerubah, adaBaru, belumSetting };
  });
  const dipilih = baris.filter((b) => b.isian.pilih);
  const adaGalat = dipilih.some((b) => b.galat || b.galatFlat);
  const totalDilewati = dipilih.reduce((n, b) => n + b.dilewati, 0);
  const sudahSemua = dipilih.length > 0 && !dipilih.some((b) => b.adaBaru);
  const tidakMasuk = motoris.filter((m) => !penerima.has(m.id));
  const tombolGenerate = useRef<HTMLButtonElement>(null);

  function ubah(id: string, ubahan: Partial<IsianProduk>) {
    setIsian((s) => ({ ...s, [id]: { ...(s[id] ?? { pilih: false, qty: "", flat: "" }), ...ubahan } }));
  }

  function pilihKategori(kategori: KategoriProduk, pilih: boolean) {
    setIsian((s) => {
      const baru = { ...s };
      for (const p of produk) if (p.kategori === kategori) baru[p.id] = { ...(s[p.id] ?? { qty: "", flat: "" }), pilih } as IsianProduk;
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
        // flat_total hanya dikirim bila diubah di form, agar generate ulang tidak menimpa tanpa sengaja.
        items: dipilih.map((b) => ({ produk_id: b.produk.id, qty: b.qty, ...(b.flatBerubah ? { flat_total: b.flat } : {}) })),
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
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Produk yang dibon</CardTitle>
          <CardDescription>
            Terisi otomatis dari tab Setting jatah; angka hari ini boleh diubah di sini. Jatah 0 dengan flat gudang terisi tidak membuat bon awal (motoris mendapat stok lewat
            penambahan). Perkiraan sisa pembawaan = flat gudang − jatah × {jumlahPenerima} motoris, hanya perkiraan; angka akhirnya diisi di tab Sisa pembawaan.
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
                      <TableHead className="w-28">Jatah per motoris</TableHead>
                      <TableHead className="w-28">Flat gudang</TableHead>
                      <TableHead className="w-28 text-right">Jatah × motoris</TableHead>
                      <TableHead className="w-32 whitespace-normal text-right">Perkiraan sisa pembawaan</TableHead>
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
                            {b.belumSetting && <Badge className="bg-warning text-warning-foreground">Belum di-setting</Badge>}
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
                        <TableCell>
                          {b.produk.is_flat ? (
                            <Input
                              inputMode="numeric"
                              value={b.isian.flat}
                              onChange={(e) => ubah(b.produk.id, { flat: saringQty(e.target.value), pilih: true })}
                              placeholder="—"
                              aria-label={`Flat gudang ${b.produk.nama}`}
                              aria-invalid={!!b.galatFlat}
                              title={b.galatFlat ?? undefined}
                              className="h-9 w-24 text-right tabular-nums"
                              disabled={libur}
                            />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {!b.isian.pilih || b.galat || b.galatFlat ? "—" : formatBulat(b.qty * jumlahPenerima)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {!b.isian.pilih || b.galat || b.galatFlat || b.flat === null ? (
                            "—"
                          ) : b.flat - b.qty * jumlahPenerima < 0 ? (
                            <Badge className="bg-warning text-warning-foreground tabular-nums" title="Jatah × motoris melebihi flat gudang">
                              {formatBulat(b.flat - b.qty * jumlahPenerima)}
                            </Badge>
                          ) : (
                            formatBulat(b.flat - b.qty * jumlahPenerima)
                          )}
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

      <Card className="order-first self-start xl:order-last">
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
          <Button className="min-h-11 w-full" onClick={bukaKonfirmasi} disabled={libur || sedangProses || !dipilih.length || !jumlahPenerima || sudahSemua}>
            <PackagePlus /> {tanggal === hariIni ? "Generate bon hari ini" : `Generate bon ${formatTanggal(tanggal)}`}
          </Button>
          {sudahSemua && jumlahPenerima > 0 && <p className="text-xs text-muted-foreground">Semua produk tercentang sudah di-generate untuk motoris tercentang.</p>}
        </CardContent>
      </Card>

      <AlertDialog open={konfirmasi} onOpenChange={(b) => !b && !sedangProses && setKonfirmasi(false)}>
        <AlertDialogContent
          onOpenAutoFocus={(e) => {
            // Fokus default di tombol Generate: cukup tekan Enter.
            e.preventDefault();
            tombolGenerate.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Generate bon {formatTanggal(tanggal)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {jumlahPenerima} motoris, {dipilih.length} produk. Generate tidak bisa dibatalkan massal.
              {totalDilewati > 0 && ` ${totalDilewati} bon awal yang sudah ada dilewati (tidak ditimpa).`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm">
            <span className="font-medium">Tidak masuk:</span> {tidakMasuk.length ? tidakMasuk.map((m) => m.nama).join(", ") : "tidak ada, semua motoris aktif masuk."}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
            <Button ref={tombolGenerate} onClick={generate} disabled={sedangProses}>
              {sedangProses && <Loader2 className="animate-spin" />}
              Generate
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
