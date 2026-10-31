"use client";

import { useState, useTransition } from "react";
import { Eye, Info, Loader2, Lock, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { hapusAturanPeriode, hitungUlangSetelahAturan, simpanAturanInsentif, type HasilAturan } from "@/app/admin/setting/actions";
import { BadgeStatusPeriode } from "@/components/admin/periode/tabel-periode";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPeriode, formatRupiah } from "@/lib/format";
import type { BarisAturan, InputAturanInsentif, PeriodeAturan, PeriodeTerdampak } from "@/lib/validasi/setting";
import { INFO_KPI, KODE_KPI, type KodeKpi } from "@/lib/validasi/target";
import { EditorAturan, type PetaAturan } from "./editor-aturan";

const KOSONG: PetaAturan = Object.fromEntries(KODE_KPI.map((k) => [k, { nominal: 0, is_penentu: false }])) as PetaAturan;

function petaDari(baris: BarisAturan[], dasar: PetaAturan): PetaAturan {
  const peta = { ...dasar };
  for (const b of baris) peta[b.kpi] = { nominal: Number(b.nominal), is_penentu: b.is_penentu };
  return peta;
}

const totalMaks = (p: PetaAturan) => KODE_KPI.reduce((s, k) => s + p[k].nominal, 0);
const beda = (a: PetaAturan, b: PetaAturan, k: KodeKpi) => a[k].nominal !== b[k].nominal || a[k].is_penentu !== b[k].is_penentu;
const penentu = (p: PetaAturan) => KODE_KPI.filter((k) => p[k].is_penentu).map((k) => INFO_KPI[k].label).join(", ") || "—";

type Edit = { periode: PeriodeAturan; baru: boolean };

export function TabAturanInsentif({ aturan, periode }: { aturan: BarisAturan[]; periode: PeriodeAturan[] }) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const [hapus, setHapus] = useState<PeriodeAturan | null>(null);
  const [ajakan, setAjakan] = useState<PeriodeTerdampak[]>([]);
  const [sedangHapus, mulaiHapus] = useTransition();
  const [sedangHitung, mulaiHitung] = useTransition();
  const [dihitung, setDihitung] = useState<string | null>(null);

  const petaDefault = petaDari(
    aturan.filter((a) => a.periode_id === null),
    KOSONG,
  );
  const khusus = new Map<string, BarisAturan[]>();
  for (const a of aturan) if (a.periode_id) khusus.set(a.periode_id, [...(khusus.get(a.periode_id) ?? []), a]);
  const efektif = (id: string) => petaDari(khusus.get(id) ?? [], petaDefault);

  function terimaHasil(hasil: HasilAturan): boolean {
    if (!hasil.ok) {
      toast.error(hasil.pesan, { duration: 10000 });
      return false;
    }
    toast.success(hasil.pesan);
    if (hasil.periodeTerdampak.length) {
      setAjakan((lama) => {
        const id = new Set(lama.map((p) => p.id));
        return [...lama, ...hasil.periodeTerdampak.filter((p) => !id.has(p.id))];
      });
    }
    return true;
  }

  async function simpan(periodeId: string | null, isi: InputAturanInsentif["aturan"]) {
    const ok = terimaHasil(await simpanAturanInsentif({ periode_id: periodeId, aturan: isi }));
    if (ok && periodeId) setEdit(null);
    return ok;
  }

  function jalankanHapus() {
    if (!hapus) return;
    mulaiHapus(async () => {
      terimaHasil(await hapusAturanPeriode({ periode_id: hapus.id }));
      setHapus(null);
    });
  }

  function hitungUlang(p: PeriodeTerdampak) {
    setDihitung(p.id);
    mulaiHitung(async () => {
      const hasil = await hitungUlangSetelahAturan({ periode_id: p.id });
      setDihitung(null);
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      setAjakan((lama) => lama.filter((x) => x.id !== p.id));
    });
  }

  const kunciDefault = KODE_KPI.map((k) => `${petaDefault[k].nominal}:${petaDefault[k].is_penentu}`).join("|");

  return (
    <div className="space-y-6">
      {ajakan.length > 0 && (
        <Alert className="border-warning">
          <RefreshCw />
          <AlertTitle>KPI penentu berubah — realisasi belum dihitung ulang</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>Status LOLOS/GUGUR tidak berubah otomatis (keputusan No. 24e). Hitung ulang periode berikut agar status mengikuti aturan baru.</p>
            <div className="flex flex-wrap gap-2">
              {ajakan.map((p) => (
                <Button key={p.id} size="sm" className="h-9" onClick={() => hitungUlang(p)} disabled={sedangHitung}>
                  {dihitung === p.id ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  Hitung ulang realisasi periode {formatPeriode(p.bulan, p.tahun)}
                </Button>
              ))}
              <Button size="sm" variant="ghost" className="h-9" onClick={() => setAjakan([])} disabled={sedangHitung}>
                <X /> Nanti saja
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Aturan default</CardTitle>
          <CardDescription>Dipakai semua periode KPI yang tidak punya aturan khusus.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <EditorAturan key={kunciDefault} idPrefix="default" awal={petaDefault} labelSimpan="Simpan aturan default" onSimpan={(isi) => simpan(null, isi)} />
          <p className="flex gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Total maksimal = jumlah semua nominal. Status target tidak ada (DATA TARGET TIDAK DITEMUKAN) atau GUGUR = semua komponen insentif 0
              (keputusan No. 5). Mengubah default tidak mengubah periode yang sudah ditutup: aturan lamanya dibekukan sebagai aturan khusus periode itu.
            </span>
          </p>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">Aturan khusus per periode</h2>
          <p className="text-sm text-muted-foreground">Menimpa default per KPI. Hapus aturan khusus = periode kembali memakai default.</p>
        </div>
        <div className="overflow-x-auto rounded-lg border bg-background">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Periode</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Aturan</TableHead>
                <TableHead>KPI penentu</TableHead>
                <TableHead className="text-right">Maks/bulan</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {periode.length ? (
                periode.map((p) => {
                  const punya = khusus.has(p.id);
                  const peta = efektif(p.id);
                  const jumlahMenimpa = KODE_KPI.filter((k) => beda(peta, petaDefault, k)).length;
                  const ditutup = p.status === "ditutup";
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium whitespace-nowrap">{formatPeriode(p.bulan, p.tahun)}</TableCell>
                      <TableCell>
                        <BadgeStatusPeriode status={p.status} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {punya ? (
                          <span className="inline-flex items-center gap-2">
                            Khusus
                            {jumlahMenimpa > 0 ? (
                              <Badge className="bg-accent text-accent-foreground">{jumlahMenimpa} KPI menimpa default</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">sama dengan default</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Default</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">{penentu(peta)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRupiah(totalMaks(peta))}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {ditutup ? (
                          punya ? (
                            <Button variant="ghost" size="sm" className="h-9" onClick={() => setEdit({ periode: p, baru: false })}>
                              <Eye /> Lihat
                            </Button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <Lock className="size-3" /> Terkunci
                            </span>
                          )
                        ) : punya ? (
                          <div className="inline-flex gap-1">
                            <Button variant="ghost" size="sm" className="h-9" onClick={() => setEdit({ periode: p, baru: false })}>
                              <Pencil /> Ubah
                            </Button>
                            <Button variant="ghost" size="sm" className="h-9 text-destructive hover:text-destructive" onClick={() => setHapus(p)}>
                              <Trash2 /> Hapus
                            </Button>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" className="h-9" onClick={() => setEdit({ periode: p, baru: true })}>
                            <Plus /> Buat dari default
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    Belum ada periode KPI.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <Dialog open={!!edit} onOpenChange={(b) => !b && setEdit(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          {edit && (
            <>
              <DialogHeader>
                <DialogTitle>Aturan insentif {formatPeriode(edit.periode.bulan, edit.periode.tahun)}</DialogTitle>
                <DialogDescription>
                  {edit.periode.status === "ditutup"
                    ? "Periode ditutup: aturan hanya bisa dilihat. Buka kembali periode lewat menu Periode KPI bila perlu koreksi."
                    : edit.baru
                      ? "Diisi dari aturan default. Ubah KPI yang berbeda untuk periode ini, lalu simpan."
                      : "KPI yang berbeda dari default ditandai Menimpa default."}
                </DialogDescription>
              </DialogHeader>
              <EditorAturan
                key={edit.periode.id}
                idPrefix={`periode-${edit.periode.id}`}
                awal={efektif(edit.periode.id)}
                pembanding={petaDefault}
                bacaSaja={edit.periode.status === "ditutup"}
                baru={edit.baru}
                labelSimpan={edit.baru ? "Simpan aturan khusus" : "Simpan perubahan"}
                onSimpan={(isi) => simpan(edit.periode.id, isi)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!hapus} onOpenChange={(b) => !b && !sedangHapus && setHapus(null)}>
        <AlertDialogContent>
          {hapus && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Hapus aturan khusus {formatPeriode(hapus.bulan, hapus.tahun)}?</AlertDialogTitle>
                <AlertDialogDescription>Periode ini kembali memakai aturan default. Isi lama tetap tersimpan di audit log.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={sedangHapus}>Batal</AlertDialogCancel>
                <Button variant="destructive" onClick={jalankanHapus} disabled={sedangHapus}>
                  {sedangHapus && <Loader2 className="animate-spin" />}
                  Hapus aturan khusus
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
