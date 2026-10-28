"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CircleCheck, Loader2, Lock, MoreHorizontal, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { aktifkanPeriode, hapusPeriode, type HasilAksiPeriode } from "@/app/admin/periode-kpi/actions";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPeriode, formatTanggal } from "@/lib/format";
import type { BarisPeriode, StatusPeriode } from "@/lib/validasi/periode";
import { DialogFormPeriode } from "./dialog-form-periode";

type Konfirmasi = { jenis: "aktif" | "hapus"; periode: BarisPeriode };

export function BadgeStatusPeriode({ status }: { status: StatusPeriode }) {
  if (status === "aktif") return <Badge className="bg-success text-success-foreground">Aktif</Badge>;
  if (status === "ditutup") {
    return (
      <Badge variant="outline">
        <Lock /> Ditutup
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-muted-foreground">
      Nonaktif
    </Badge>
  );
}

export function TabelPeriode({ data, hariIni }: { data: BarisPeriode[]; hariIni: string }) {
  const [formBuka, setFormBuka] = useState(false);
  const [dipilih, setDipilih] = useState<BarisPeriode | null>(null);
  const [konfirmasi, setKonfirmasi] = useState<Konfirmasi | null>(null);
  const [sedangProses, mulai] = useTransition();

  function jalankanKonfirmasi() {
    if (!konfirmasi) return;
    const { jenis, periode } = konfirmasi;
    mulai(async () => {
      const hasil: HasilAksiPeriode = jenis === "hapus" ? await hapusPeriode(periode.id) : await aktifkanPeriode(periode.id);
      setKonfirmasi(null);
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan, { duration: 8000 });
    });
  }

  const aktif = data.find((p) => p.status === "aktif");

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Periode aktif:{" "}
          <span className="font-medium text-foreground">{aktif ? formatPeriode(aktif.bulan, aktif.tahun) : "belum ada"}</span>
        </p>
        <Button
          className="h-9"
          onClick={() => {
            setDipilih(null);
            setFormBuka(true);
          }}
        >
          <Plus /> Tambah periode
        </Button>
      </div>

      <div className="overflow-hidden rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Periode</TableHead>
              <TableHead>Tgl mulai</TableHead>
              <TableHead>Tgl selesai</TableHead>
              <TableHead className="text-right">HK target</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Target terisi</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length ? (
              data.map((p) => (
                <TableRow key={p.id} className={p.status === "aktif" ? "bg-accent/15" : undefined}>
                  <TableCell className="font-medium whitespace-nowrap">{formatPeriode(p.bulan, p.tahun)}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatTanggal(p.tgl_mulai)}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatTanggal(p.tgl_selesai)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {p.hk_target}
                    {p.hk_target_manual && (
                      <Badge variant="outline" className="ml-2">
                        manual
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <BadgeStatusPeriode status={p.status} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{p.jumlah_target}</TableCell>
                  <TableCell>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-9 data-[state=open]:bg-muted">
                          <MoreHorizontal />
                          <span className="sr-only">Aksi untuk {formatPeriode(p.bulan, p.tahun)}</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem
                          onClick={() => {
                            setDipilih(p);
                            setFormBuka(true);
                          }}
                        >
                          <Pencil /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/target-kpi?periode=${p.id}`}>
                            <Target /> Lihat target
                          </Link>
                        </DropdownMenuItem>
                        {p.status !== "aktif" && (
                          <DropdownMenuItem onClick={() => setKonfirmasi({ jenis: "aktif", periode: p })}>
                            <CircleCheck /> Jadikan aktif
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => setKonfirmasi({ jenis: "hapus", periode: p })}>
                          <Trash2 /> Hapus
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  Belum ada periode. Klik Tambah periode.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <DialogFormPeriode buka={formBuka} onBukaBerubah={setFormBuka} periode={dipilih} hariIni={hariIni} />

      <AlertDialog open={!!konfirmasi} onOpenChange={(b) => !b && !sedangProses && setKonfirmasi(null)}>
        <AlertDialogContent>
          {konfirmasi && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {konfirmasi.jenis === "hapus" ? "Hapus periode?" : "Jadikan periode aktif?"}{" "}
                  {formatPeriode(konfirmasi.periode.bulan, konfirmasi.periode.tahun)}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {konfirmasi.jenis === "hapus"
                    ? "Periode hanya bisa dihapus bila belum punya target atau realisasi. Bila sudah, ubah statusnya menjadi nonaktif atau ditutup."
                    : aktif
                      ? `${formatPeriode(aktif.bulan, aktif.tahun)} akan otomatis dinonaktifkan. Motoris melihat target periode yang aktif.`
                      : "Motoris melihat target periode yang aktif."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
                <Button variant={konfirmasi.jenis === "hapus" ? "destructive" : "default"} onClick={jalankanKonfirmasi} disabled={sedangProses}>
                  {sedangProses && <Loader2 className="animate-spin" />}
                  {konfirmasi.jenis === "hapus" ? "Hapus" : "Jadikan aktif"}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
