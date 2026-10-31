"use client";

import { useState, useTransition } from "react";
import { Calculator, Copy, Loader2, Lock, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { hapusParameterGaji } from "@/app/admin/setting/actions";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPeriode, formatRupiah } from "@/lib/format";
import { formatPersen, labelBerlakuSlip, type BarisParameterGaji } from "@/lib/validasi/setting";
import { DialogParameterGaji, type TargetForm } from "./dialog-parameter-gaji";
import { PratinjauSlip } from "./pratinjau-slip";

const PESAN_TERKUNCI = "Sudah dipakai slip, buat baris baru";

export function TabParameterGaji({ data, hariIni }: { data: BarisParameterGaji[]; hariIni: string }) {
  const [form, setForm] = useState<TargetForm | null>(null);
  const [pratinjau, setPratinjau] = useState<BarisParameterGaji | null>(null);
  const [hapus, setHapus] = useState<BarisParameterGaji | null>(null);
  const [sedangProses, mulai] = useTransition();

  const [tahunIni, bulanIni] = hariIni.split("-").map(Number);
  const berlaku = data.find((p) => p.berlaku_slip_ini);

  function jalankanHapus() {
    if (!hapus) return;
    mulai(async () => {
      const hasil = await hapusParameterGaji(hapus.id);
      setHapus(null);
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Slip {formatPeriode(bulanIni, tahunIni)} memakai:{" "}
          <span className="font-medium text-foreground">{berlaku ? labelBerlakuSlip(berlaku.bulan, berlaku.tahun) : "belum ada parameter"}</span>
        </p>
        <Button className="h-9" onClick={() => setForm({ mode: "baru", sumber: data[0] ?? null })}>
          <Plus /> Parameter baru
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Berlaku</TableHead>
              <TableHead className="text-right">Gaji pokok/hari</TableHead>
              <TableHead className="text-right">Bensin/hari</TableHead>
              <TableHead className="text-right">Makan/hari</TableHead>
              <TableHead className="text-right">Tunjangan tetap</TableHead>
              <TableHead className="text-right">Dasar upah BPJS</TableHead>
              <TableHead className="text-right">BPJS TK</TableHead>
              <TableHead className="text-right">BPJS Kes</TableHead>
              <TableHead className="text-right">Jaminan</TableHead>
              <TableHead className="text-right">Transfer non-BCA</TableHead>
              <TableHead className="text-right">Dipakai slip</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length ? (
              data.map((p) => {
                const terkunci = p.jumlah_slip > 0;
                return (
                  <TableRow key={p.id} className={p.berlaku_slip_ini ? "bg-accent/15" : undefined}>
                    <TableCell className="font-medium whitespace-nowrap">
                      <div>{labelBerlakuSlip(p.bulan, p.tahun)}</div>
                      {p.berlaku_slip_ini && <Badge className="mt-1 bg-accent text-accent-foreground">Berlaku slip bulan ini</Badge>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.gaji_pokok_harian)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.uang_bensin_harian)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.uang_makan_harian)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.tunjangan_tetap)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.dasar_upah_bpjs)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPersen(p.persen_bpjs_tk)}%</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPersen(p.persen_bpjs_kes)}%</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.jaminan)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(p.biaya_transfer_non_bca)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {terkunci ? (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="size-3.5 text-muted-foreground" /> {p.jumlah_slip}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-9 data-[state=open]:bg-muted">
                            <MoreHorizontal />
                            <span className="sr-only">Aksi untuk {labelBerlakuSlip(p.bulan, p.tahun)}</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          <DropdownMenuItem onClick={() => setPratinjau(p)}>
                            <Calculator /> Pratinjau slip
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setForm({ mode: "baru", sumber: p })}>
                            <Copy /> Buat baris baru dari ini
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {terkunci ? (
                            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                              <Lock className="mr-1 inline size-3" />
                              {PESAN_TERKUNCI}
                            </DropdownMenuLabel>
                          ) : (
                            <>
                              <DropdownMenuItem onClick={() => setForm({ mode: "edit", baris: p })}>
                                <Pencil /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem variant="destructive" onClick={() => setHapus(p)}>
                                <Trash2 /> Hapus
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={12} className="h-24 text-center text-muted-foreground">
                  Belum ada parameter gaji. Klik Parameter baru.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Slip bulan X memakai baris terbaru yang berlaku mulai slip bulan X atau sebelumnya. Baris baru tidak boleh berlaku mundur ke bulan yang sudah
        punya slip.
      </p>

      <DialogParameterGaji target={form} onTutup={() => setForm(null)} hariIni={hariIni} />

      <Dialog open={!!pratinjau} onOpenChange={(b) => !b && setPratinjau(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pratinjau slip</DialogTitle>
            <DialogDescription>{pratinjau ? labelBerlakuSlip(pratinjau.bulan, pratinjau.tahun) : ""}</DialogDescription>
          </DialogHeader>
          {pratinjau && <PratinjauSlip key={pratinjau.id} idPrefix="riwayat" parameterId={pratinjau.id} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!hapus} onOpenChange={(b) => !b && !sedangProses && setHapus(null)}>
        <AlertDialogContent>
          {hapus && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Hapus parameter {labelBerlakuSlip(hapus.bulan, hapus.tahun).toLowerCase()}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Baris ini belum dipakai slip. Setelah dihapus, slip bulan itu memakai baris sebelumnya. Isi lama tetap tersimpan di audit log.
                </AlertDialogDescription>
              </AlertDialogHeader>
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
