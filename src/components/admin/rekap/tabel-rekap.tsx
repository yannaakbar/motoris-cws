"use client";

import { Fragment, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { hapusRekap, koreksiRekap, muatFormKoreksi } from "@/app/admin/rekap-harian/actions";
import { PemilihTanggal } from "@/components/admin/bon-stok/pemilih-tanggal";
import { FormRekap } from "@/components/rekap/form-rekap";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatBulat, formatRupiah, formatTanggal } from "@/lib/format";
import type { FormRekapAwal } from "@/lib/rekap/muat-form";
import type { KolomRekapTotal } from "@/lib/validasi/rekap";

export type BarisRekapAdmin = KolomRekapTotal & {
  nama: string;
  id_karyawan: string | null;
  nama_nplus: string | null;
  item: { produk_id: string; nama: string; kategori: "rokok" | "gonusa"; ec: number; qty: number; harga: number }[];
};

type Motoris = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };

type Props = {
  tanggal: string;
  hariIni: string;
  karyawan: string | null;
  motoris: Motoris[];
  baris: BarisRekapAdmin[];
  belum: Motoris[];
};

type Edit = { karyawanId: string; nama: string; tanggal: string; form: FormRekapAwal | null; baru: boolean };

const SEMUA = "semua";

export function TabelRekapAdmin({ tanggal, hariIni, karyawan, motoris, baris, belum }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [buka, setBuka] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<Edit | null>(null);
  const [tambahBuka, setTambahBuka] = useState(false);
  const [tambah, setTambah] = useState<{ karyawanId: string; tanggal: string }>({ karyawanId: "", tanggal });
  const [hapus, setHapus] = useState<BarisRekapAdmin | null>(null);
  const [alasanHapus, setAlasanHapus] = useState("");
  const [sedangProses, mulai] = useTransition();

  function gantiKaryawan(id: string) {
    const q = new URLSearchParams({ tanggal });
    if (id !== SEMUA) q.set("karyawan", id);
    router.push(`${pathname}?${q}`, { scroll: false });
  }

  function toggle(id: string) {
    setBuka((s) => {
      const baru = new Set(s);
      if (baru.has(id)) baru.delete(id);
      else baru.add(id);
      return baru;
    });
  }

  function bukaForm(karyawanId: string, tgl: string, baru: boolean) {
    const m = motoris.find((x) => x.id === karyawanId);
    if (!m) return;
    mulai(async () => {
      const form = await muatFormKoreksi(karyawanId, tgl);
      if (!form) {
        toast.error("Data rekap gagal dimuat.");
        return;
      }
      if (baru && form.rekapId) toast.info(`${m.nama} sudah punya rekap ${formatTanggal(tgl)}; form dibuka sebagai koreksi.`);
      setTambahBuka(false);
      setEdit({ karyawanId, nama: m.nama, tanggal: tgl, form, baru: !form.rekapId });
    });
  }

  function jalankanHapus() {
    if (!hapus) return;
    if (alasanHapus.trim().length < 3) {
      toast.error("Alasan wajib diisi (min. 3 karakter).");
      return;
    }
    mulai(async () => {
      const hasil = await hapusRekap({ id: hapus.id, alasan: alasanHapus.trim() });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      setHapus(null);
      setAlasanHapus("");
    });
  }

  const total = baris.reduce(
    (t, b) => ({ nominal: t.nominal + Number(b.total_nominal_rokok), qty: t.qty + b.total_qty_rokok, kopi: t.kopi + b.total_qty_kopi }),
    { nominal: 0, qty: 0, kopi: 0 },
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <PemilihTanggal tanggal={tanggal} />
        <div className="grid gap-1.5">
          <Label>Motoris</Label>
          <Select value={karyawan ?? SEMUA} onValueChange={gantiKaryawan}>
            <SelectTrigger className="h-9! w-56" aria-label="Filter motoris">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEMUA}>Semua motoris</SelectItem>
              {motoris.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.nama}
                  {m.status === "nonaktif" ? " · nonaktif" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex-1" />
        <Button
          className="h-9"
          onClick={() => {
            setTambah({ karyawanId: belum[0]?.id ?? "", tanggal });
            setTambahBuka(true);
          }}
        >
          <Plus /> Tambah rekap terlewat
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Rekap masuk", formatBulat(baris.length)],
          ["Total rokok", `${formatRupiah(total.nominal)} · ${formatBulat(total.qty)} bks`],
          ["Total Kopi", formatBulat(total.kopi)],
          ["Belum rekap", formatBulat(belum.length)],
        ].map(([label, nilai]) => (
          <Card key={label} className="py-3">
            <CardContent className="px-4">
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="text-lg font-semibold tabular-nums">{nilai}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {belum.length > 0 && (
        <p className="text-xs text-muted-foreground">Belum rekap: {belum.map((m) => m.nama).join(", ")}</p>
      )}

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>Motoris</TableHead>
              <TableHead className="text-right">Call</TableHead>
              <TableHead className="text-right">EC P1</TableHead>
              <TableHead className="text-right">EC P2</TableHead>
              <TableHead className="text-right">EC GDP</TableHead>
              <TableHead className="text-right">QTY rokok</TableHead>
              <TableHead className="text-right">Nominal rokok</TableHead>
              <TableHead className="text-right">Kopi</TableHead>
              <TableHead className="text-right">N+</TableHead>
              <TableHead className="text-right">Tunai Gonusa</TableHead>
              <TableHead className="text-right">Transfer</TableHead>
              <TableHead className="text-right">Biaya</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {baris.map((b) => (
              <Fragment key={b.id}>
                <TableRow>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => toggle(b.id)}
                      className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted"
                      aria-expanded={buka.has(b.id)}
                      aria-label={`Detail produk ${b.nama}`}
                    >
                      {buka.has(b.id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                    </button>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{b.nama}</div>
                    <div className="text-xs text-muted-foreground">{b.id_karyawan}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatBulat(b.call)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatBulat(b.ec_p1)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatBulat(b.ec_p2)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatBulat(b.total_ec_gdp)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatBulat(b.total_qty_rokok)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(Number(b.total_nominal_rokok))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatBulat(b.total_qty_kopi)}</TableCell>
                  <TableCell className="text-right tabular-nums" title={b.nama_nplus ?? undefined}>
                    {formatBulat(b.nplus)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(Number(b.tunai_gonusa))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(Number(b.transfer))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(Number(b.biaya))}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => bukaForm(b.karyawan_id, b.tanggal, false)} disabled={sedangProses} aria-label={`Koreksi rekap ${b.nama}`}>
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setHapus(b)}
                        disabled={sedangProses}
                        aria-label={`Hapus rekap ${b.nama}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {buka.has(b.id) && (
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableCell />
                    <TableCell colSpan={13}>
                      {b.item.length ? (
                        <table className="text-xs">
                          <thead className="text-muted-foreground">
                            <tr>
                              <th className="pr-6 text-left font-medium">Produk</th>
                              <th className="pr-6 text-right font-medium">EC</th>
                              <th className="pr-6 text-right font-medium">QTY</th>
                              <th className="pr-6 text-right font-medium">Harga</th>
                              <th className="text-right font-medium">Nominal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {b.item.map((i) => (
                              <tr key={i.produk_id}>
                                <td className="pr-6">{i.nama}</td>
                                <td className="pr-6 text-right tabular-nums">{formatBulat(i.ec)}</td>
                                <td className="pr-6 text-right tabular-nums">{formatBulat(i.qty)}</td>
                                <td className="pr-6 text-right tabular-nums">{formatRupiah(i.harga)}</td>
                                <td className="text-right tabular-nums">{formatRupiah(i.qty * i.harga)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <span className="text-xs text-muted-foreground">Tanpa penjualan produk.</span>
                      )}
                      {b.nplus > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          N+ {formatBulat(b.nplus)} {b.nama_nplus ?? ""} (bonus, tidak dihitung penjualan)
                        </p>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
            {!baris.length && (
              <TableRow>
                <TableCell colSpan={14} className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada rekap pada {formatTanggal(tanggal)}.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Tambah rekap terlewat: pilih motoris & tanggal */}
      <Sheet open={tambahBuka} onOpenChange={(b) => !sedangProses && setTambahBuka(b)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Tambah rekap terlewat</SheetTitle>
            <SheetDescription>Pilih motoris dan tanggal (Senin–Jumat, tidak boleh tanggal yang akan datang).</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4">
            <div className="grid gap-1.5">
              <Label>Motoris</Label>
              <Select value={tambah.karyawanId} onValueChange={(v) => setTambah((t) => ({ ...t, karyawanId: v }))}>
                <SelectTrigger className="h-10! w-full" aria-label="Pilih motoris">
                  <SelectValue placeholder="Pilih motoris" />
                </SelectTrigger>
                <SelectContent>
                  {motoris.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.nama}
                      {m.status === "nonaktif" ? " · nonaktif" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tanggal-terlewat">Tanggal</Label>
              <Input
                id="tanggal-terlewat"
                type="date"
                max={hariIni}
                value={tambah.tanggal}
                onChange={(e) => setTambah((t) => ({ ...t, tanggal: e.target.value }))}
                className="h-10"
              />
            </div>
            <Button onClick={() => bukaForm(tambah.karyawanId, tambah.tanggal, true)} disabled={!tambah.karyawanId || !tambah.tanggal || sedangProses}>
              {sedangProses && <Loader2 className="animate-spin" />}
              Buka form rekap
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Form koreksi / tambah */}
      <Sheet open={!!edit} onOpenChange={(b) => !b && setEdit(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {edit?.form && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {edit.baru ? "Tambah rekap" : "Koreksi rekap"} {edit.nama}
                </SheetTitle>
                <SheetDescription>
                  {formatTanggal(edit.tanggal)}. Stok dan realisasi KPI dihitung ulang setelah disimpan.
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6">
                <FormRekap
                  produk={edit.form.produk}
                  nplus={edit.form.nplus}
                  awal={edit.form.awal}
                  butuhAlasan
                  labelKirim={edit.baru ? "Simpan rekap" : "Simpan koreksi"}
                  kirim={(data, alasan) => koreksiRekap({ karyawan_id: edit.karyawanId, tanggal: edit.tanggal, data, alasan })}
                  onBerhasil={() => {
                    setEdit(null);
                    if (edit.tanggal !== tanggal) router.push(`${pathname}?${new URLSearchParams({ tanggal: edit.tanggal })}`, { scroll: false });
                  }}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!hapus} onOpenChange={(b) => !b && !sedangProses && setHapus(null)}>
        <AlertDialogContent>
          {hapus && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Hapus rekap {hapus.nama}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Rekap {formatTanggal(hapus.tanggal)} disembunyikan (data tetap tersimpan di audit), stok terjual & N+ dikembalikan, dan realisasi KPI dihitung ulang.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="alasan-hapus">Alasan</Label>
                <Textarea id="alasan-hapus" value={alasanHapus} onChange={(e) => setAlasanHapus(e.target.value)} maxLength={200} />
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
                <Button variant="destructive" onClick={jalankanHapus} disabled={sedangProses}>
                  {sedangProses && <Loader2 className="animate-spin" />}
                  Hapus
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
