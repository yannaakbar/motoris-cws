"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Loader2, RefreshCw, Sparkles, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { batalDibayar, generateInsentif, hapusInsentif, tandaiDibayar } from "@/app/admin/insentif/actions";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatPeriode, formatRupiah, formatTanggal } from "@/lib/format";
import { LABEL_KOMPONEN, type BarisInsentif, type KomponenInsentif } from "@/lib/validasi/insentif";
import type { BarisPeriode } from "@/lib/validasi/periode";
import { KELAS_STATUS_KPI, LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";

export type MotorisInsentif = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };

type Props = {
  periode: BarisPeriode;
  semuaPeriode: BarisPeriode[];
  motoris: MotorisInsentif[];
  punyaRealisasi: string[];
  baris: BarisInsentif[];
  kolom: KomponenInsentif[];
  hariIni: string;
  belumSelesai: boolean;
};

type Dialog =
  | { jenis: "timpa" }
  | { jenis: "bayar"; tanggal: string }
  | { jenis: "batal" | "hapus"; baris: BarisInsentif; alasan: string };

const SEMUA = "semua";

export function TabelInsentif({ periode, semuaPeriode, motoris, punyaRealisasi, baris, kolom, hariIni, belumSelesai }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [target, setTarget] = useState<string>(SEMUA);
  const [dipilih, setDipilih] = useState<Set<string>>(new Set());
  const [sedangProses, mulai] = useTransition();

  const petaMotoris = useMemo(() => new Map(motoris.map((m) => [m.id, m])), [motoris]);
  const urut = useMemo(
    () => [...baris].sort((a, b) => (petaMotoris.get(a.karyawan_id)?.nama ?? "").localeCompare(petaMotoris.get(b.karyawan_id)?.nama ?? "")),
    [baris, petaMotoris],
  );
  const sudahAda = new Set(baris.map((b) => b.karyawan_id));
  const belumDigenerate = punyaRealisasi.map((id) => petaMotoris.get(id)).filter((m): m is MotorisInsentif => !!m && !sudahAda.has(m.id));
  const pesertaGenerate = punyaRealisasi.map((id) => petaMotoris.get(id)).filter((m): m is MotorisInsentif => !!m);
  pesertaGenerate.sort((a, b) => a.nama.localeCompare(b.nama));

  const bisaDibayar = (b: BarisInsentif) => b.status_bayar === "belum" && !b.kedaluwarsa && !belumSelesai && b.sumber !== "migrasi";
  const pilihan = urut.filter((b) => dipilih.has(b.id) && bisaDibayar(b));
  const semuaBisa = urut.filter(bisaDibayar);
  const jumlahKedaluwarsa = baris.filter((b) => b.kedaluwarsa).length;
  const jumlahBelum = baris.filter((b) => b.status_bayar === "belum");
  const bisaDitimpa = jumlahBelum.filter((b) => b.sumber !== "migrasi");
  const jumlahSudah = baris.filter((b) => b.status_bayar === "sudah");
  const total = (daftar: BarisInsentif[]) => daftar.reduce((n, b) => n + Number(b.total), 0);

  function ubahPilih(id: string, centang: boolean) {
    setDipilih((s) => {
      const baru = new Set(s);
      if (centang) baru.add(id);
      else baru.delete(id);
      return baru;
    });
  }

  function generate(timpa: boolean) {
    mulai(async () => {
      const hasil = await generateInsentif({ periode_id: periode.id, karyawan_id: target === SEMUA ? null : target, timpa });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      if (hasil.peringatan) toast.warning(hasil.peringatan, { duration: 10000 });
      setDialog(null);
    });
  }

  function simpanDialog() {
    if (!dialog || dialog.jenis === "timpa") return;
    if (dialog.jenis === "bayar") {
      if (!dialog.tanggal || dialog.tanggal > hariIni) {
        toast.error("Tanggal bayar tidak boleh kosong atau di masa depan.");
        return;
      }
      mulai(async () => {
        const hasil = await tandaiDibayar({ ids: pilihan.map((b) => b.id), tanggal: dialog.tanggal });
        if (!hasil.ok) {
          toast.error(hasil.pesan, { duration: 10000 });
          return;
        }
        toast.success(hasil.pesan);
        setDipilih(new Set());
        setDialog(null);
      });
      return;
    }
    if (dialog.alasan.trim().length < 3) {
      toast.error("Alasan wajib diisi (min. 3 karakter).");
      return;
    }
    mulai(async () => {
      const input = { id: dialog.baris.id, alasan: dialog.alasan.trim() };
      const hasil = dialog.jenis === "batal" ? await batalDibayar(input) : await hapusInsentif(input);
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      setDialog(null);
    });
  }

  const namaDialog = dialog && (dialog.jenis === "batal" || dialog.jenis === "hapus") ? petaMotoris.get(dialog.baris.karyawan_id)?.nama : "";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={periode.id} onValueChange={(id) => router.push(`/admin/insentif?periode=${id}`)}>
          <SelectTrigger className="h-9! w-52" aria-label="Pilih periode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {semuaPeriode.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {formatPeriode(p.bulan, p.tahun)}
                {p.status === "aktif" ? " · aktif" : p.status === "ditutup" ? " · ditutup" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {formatTanggal(periode.tgl_mulai)} – {formatTanggal(periode.tgl_selesai)}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total insentif periode</CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-2xl font-semibold tabular-nums">{formatRupiah(total(baris))}</CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Belum dibayar</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <div className="text-2xl font-semibold tabular-nums">{jumlahBelum.length} motoris</div>
            <div className="text-sm text-muted-foreground tabular-nums">{formatRupiah(total(jumlahBelum))}</div>
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Sudah dibayar</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <div className="text-2xl font-semibold tabular-nums">{jumlahSudah.length} motoris</div>
            <div className="text-sm text-muted-foreground tabular-nums">{formatRupiah(total(jumlahSudah))}</div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={target} onValueChange={setTarget}>
          <SelectTrigger className="h-9! w-56" aria-label="Motoris yang digenerate">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua motoris ({pesertaGenerate.length})</SelectItem>
            {pesertaGenerate.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.nama}
                {m.id_karyawan ? ` · ${m.id_karyawan}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="h-9" onClick={() => generate(false)} disabled={sedangProses || !pesertaGenerate.length}>
          {sedangProses && !dialog ? <Loader2 className="animate-spin" /> : <Sparkles />}
          Generate
        </Button>
        <Button variant="outline" className="h-9" onClick={() => setDialog({ jenis: "timpa" })} disabled={sedangProses || !bisaDitimpa.length}>
          <RefreshCw />
          Generate ulang yang belum dibayar
        </Button>
        <div className="flex-1" />
        <Button
          variant="outline"
          className="h-9"
          onClick={() => setDialog({ jenis: "bayar", tanggal: hariIni })}
          disabled={sedangProses || !pilihan.length}
        >
          <BadgeCheck />
          Tandai dibayar{pilihan.length ? ` (${pilihan.length})` : ""}
        </Button>
      </div>

      {jumlahKedaluwarsa > 0 && (
        <p className="rounded-md border border-warning px-3 py-2 text-sm">
          {jumlahKedaluwarsa} insentif belum dibayar tidak sesuai realisasi/aturan terbaru. Generate ulang sebelum ditandai dibayar.
        </p>
      )}

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Pilih semua yang bisa dibayar"
                  checked={semuaBisa.length > 0 && semuaBisa.every((b) => dipilih.has(b.id))}
                  onCheckedChange={(c) => setDipilih(c === true ? new Set(semuaBisa.map((b) => b.id)) : new Set())}
                  disabled={!semuaBisa.length}
                />
              </TableHead>
              <TableHead>Motoris</TableHead>
              <TableHead>Status KPI</TableHead>
              {kolom.map((k) => (
                <TableHead key={k} className="text-right">
                  {LABEL_KOMPONEN[k]}
                </TableHead>
              ))}
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Pembayaran</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {urut.map((b) => {
              const m = petaMotoris.get(b.karyawan_id);
              return (
                <TableRow key={b.id}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Pilih ${m?.nama ?? "motoris"}`}
                      checked={dipilih.has(b.id) && bisaDibayar(b)}
                      onCheckedChange={(c) => ubahPilih(b.id, c === true)}
                      disabled={!bisaDibayar(b)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{m?.nama ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{m?.id_karyawan}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge className={KELAS_STATUS_KPI[b.status_kpi]}>{LABEL_STATUS_KPI[b.status_kpi]}</Badge>
                      {b.kedaluwarsa && <Badge className="bg-warning text-warning-foreground">Realisasi berubah, generate ulang</Badge>}
                      {b.sumber === "migrasi" && (
                        <Badge variant="secondary" title="Diimpor dari sheet v1.3 apa adanya; hanya-baca, dibayar lewat slip gaji">Arsip v1.3</Badge>
                      )}
                    </div>
                  </TableCell>
                  {kolom.map((k) => (
                    <TableCell key={k} className="text-right tabular-nums">
                      {Number(b[k]) > 0 ? formatRupiah(b[k]) : <span className="text-muted-foreground">0</span>}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-semibold tabular-nums">{formatRupiah(b.total)}</TableCell>
                  <TableCell>
                    {b.status_bayar === "sudah" ? (
                      <div>
                        <Badge className="bg-success text-success-foreground">Sudah</Badge>
                        <div className="text-xs text-muted-foreground">{formatTanggal(b.dibayar_pada)}</div>
                      </div>
                    ) : (
                      <Badge variant="outline">Belum</Badge>
                    )}
                    {b.status_slip && <div className="text-xs text-muted-foreground">Slip {b.status_slip}</div>}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {b.sumber === "migrasi" ? null : b.status_bayar === "sudah" ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDialog({ jenis: "batal", baris: b, alasan: "" })}
                          disabled={sedangProses}
                          aria-label={`Batal dibayar ${m?.nama ?? ""}`}
                          title="Batal dibayar"
                        >
                          <Undo2 />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDialog({ jenis: "hapus", baris: b, alasan: "" })}
                          disabled={sedangProses}
                          aria-label={`Hapus insentif ${m?.nama ?? ""}`}
                          title="Hapus"
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {belumDigenerate.map((m) => (
              <TableRow key={m.id} className="text-muted-foreground">
                <TableCell />
                <TableCell>
                  <div className="font-medium text-foreground">{m.nama}</div>
                  <div className="text-xs">{m.id_karyawan}</div>
                </TableCell>
                <TableCell colSpan={kolom.length + 4} className="text-sm">
                  Punya realisasi, insentif belum digenerate.
                </TableCell>
              </TableRow>
            ))}
            {!urut.length && !belumDigenerate.length && (
              <TableRow>
                <TableCell colSpan={kolom.length + 6} className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada realisasi di periode ini.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Kolom KPI yang nominal aturannya 0 disembunyikan. Insentif yang sudah dibayar tidak ditimpa generate ulang.
      </p>

      <AlertDialog open={dialog?.jenis === "timpa"} onOpenChange={(b) => !b && !sedangProses && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Generate ulang insentif {formatPeriode(periode.bulan, periode.tahun)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {target === SEMUA
                ? `${bisaDitimpa.length} insentif yang belum dibayar dihitung ulang dari realisasi dan aturan terbaru.`
                : `Insentif ${petaMotoris.get(target)?.nama ?? ""} dihitung ulang bila belum dibayar.`}{" "}
              Yang sudah dibayar dilewati.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
            <Button onClick={() => generate(true)} disabled={sedangProses}>
              {sedangProses && <Loader2 className="animate-spin" />}
              Generate ulang
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!dialog && dialog.jenis !== "timpa"} onOpenChange={(b) => !b && !sedangProses && setDialog(null)}>
        <DialogContent>
          {dialog?.jenis === "bayar" && (
            <>
              <DialogHeader>
                <DialogTitle>Tandai {pilihan.length} insentif dibayar</DialogTitle>
                <DialogDescription>Total {formatRupiah(total(pilihan))}.</DialogDescription>
              </DialogHeader>
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {pilihan.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2">
                    <span>{petaMotoris.get(b.karyawan_id)?.nama}</span>
                    <span className="tabular-nums">{formatRupiah(b.total)}</span>
                  </li>
                ))}
              </ul>
              <div className="grid gap-1.5">
                <Label htmlFor="tanggal-bayar">Tanggal bayar</Label>
                <Input
                  id="tanggal-bayar"
                  type="date"
                  max={hariIni}
                  value={dialog.tanggal}
                  onChange={(e) => setDialog({ ...dialog, tanggal: e.target.value })}
                />
              </div>
            </>
          )}
          {(dialog?.jenis === "batal" || dialog?.jenis === "hapus") && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog.jenis === "batal" ? "Batal dibayar" : "Hapus insentif"} {namaDialog}
                </DialogTitle>
                <DialogDescription>
                  {dialog.jenis === "batal"
                    ? "Insentif kembali berstatus belum dibayar. Tercatat di audit."
                    : "Insentif dihapus dari daftar (data lama tetap tersimpan di audit) dan bisa digenerate lagi."}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="alasan-insentif">Alasan</Label>
                <Textarea id="alasan-insentif" value={dialog.alasan} onChange={(e) => setDialog({ ...dialog, alasan: e.target.value })} maxLength={200} />
              </div>
            </>
          )}
          {dialog && dialog.jenis !== "timpa" && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialog(null)} disabled={sedangProses}>
                Batal
              </Button>
              <Button onClick={simpanDialog} disabled={sedangProses} variant={dialog.jenis === "hapus" ? "destructive" : "default"}>
                {sedangProses && <Loader2 className="animate-spin" />}
                {dialog.jenis === "bayar" ? "Tandai dibayar" : dialog.jenis === "batal" ? "Batal dibayar" : "Hapus"}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
