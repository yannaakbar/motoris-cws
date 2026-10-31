"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PencilLine, RefreshCw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { batalkanOverride, hitungUlangPeriode, overrideRealisasi } from "@/app/admin/realisasi-kpi/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatBulat, formatPeriode, formatTanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BarisPeriode } from "@/lib/validasi/periode";
import {
  KELAS_STATUS_KPI,
  KODE_REALISASI,
  LABEL_STATUS_KPI,
  type BarisRealisasi,
  type KodeRealisasi,
} from "@/lib/validasi/realisasi";
import type { BarisTarget } from "@/lib/validasi/target";

export type BarisTabelRealisasi = {
  motoris: { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };
  target: BarisTarget | null;
  realisasi: BarisRealisasi | null;
};

const LABEL: Record<KodeRealisasi, string> = {
  ec_p1: "EC P1",
  ec_p2: "EC P2",
  ec_gdp: "EC GDP",
  omset: "Omset",
  call: "Call",
  kopi: "Kopi",
  hk_aktual: "HK",
};

function nilaiTarget(t: BarisTarget | null, k: KodeRealisasi): number | null {
  if (!t) return null;
  return Number(k === "hk_aktual" ? t.hk : t[k]);
}

type Dialog =
  | { jenis: "override"; baris: BarisTabelRealisasi; nilai: Record<KodeRealisasi, string>; alasan: string }
  | { jenis: "batal"; baris: BarisTabelRealisasi; alasan: string };

type Props = { periode: BarisPeriode; semuaPeriode: BarisPeriode[]; baris: BarisTabelRealisasi[] };

export function TabelRealisasi({ periode, semuaPeriode, baris }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [sedangProses, mulai] = useTransition();
  const ditutup = periode.status === "ditutup";

  function hitungUlang() {
    mulai(async () => {
      const hasil = await hitungUlangPeriode({ periode_id: periode.id });
      if (hasil.ok) toast.success(hasil.pesan);
      else toast.error(hasil.pesan, { duration: 10000 });
    });
  }

  function bukaOverride(b: BarisTabelRealisasi) {
    const r = b.realisasi;
    setDialog({
      jenis: "override",
      baris: b,
      nilai: Object.fromEntries(KODE_REALISASI.map((k) => [k, String(r ? r[k] : 0)])) as Record<KodeRealisasi, string>,
      alasan: "",
    });
  }

  function simpanDialog() {
    if (!dialog) return;
    if (dialog.alasan.trim().length < 3) {
      toast.error("Alasan wajib diisi (min. 3 karakter).");
      return;
    }
    mulai(async () => {
      const hasil =
        dialog.jenis === "override"
          ? await overrideRealisasi({
              periode_id: periode.id,
              karyawan_id: dialog.baris.motoris.id,
              nilai: Object.fromEntries(KODE_REALISASI.map((k) => [k, Number(dialog.nilai[k] || 0)])) as Record<KodeRealisasi, number>,
              alasan: dialog.alasan.trim(),
            })
          : await batalkanOverride({ periode_id: periode.id, karyawan_id: dialog.baris.motoris.id, alasan: dialog.alasan.trim() });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      setDialog(null);
    });
  }

  const jumlah = baris.reduce(
    (n, b) => {
      const s = b.realisasi?.status_kpi;
      if (s === "lolos") n.lolos++;
      else if (s === "gugur") n.gugur++;
      else n.lain++;
      return n;
    },
    { lolos: 0, gugur: 0, lain: 0 },
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={periode.id} onValueChange={(id) => router.push(`/admin/realisasi-kpi?periode=${id}`)}>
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
          {formatTanggal(periode.tgl_mulai)} – {formatTanggal(periode.tgl_selesai)} · HK target {periode.hk_target}
        </p>
        <div className="flex-1" />
        <p className="text-sm">
          <span className="font-medium text-success">{jumlah.lolos} LOLOS</span> · <span className="font-medium text-destructive">{jumlah.gugur} GUGUR</span> ·{" "}
          <span className="text-muted-foreground">{jumlah.lain} lainnya</span>
        </p>
        <Button variant="outline" className="h-9" onClick={hitungUlang} disabled={ditutup || sedangProses}>
          {sedangProses && !dialog ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Hitung ulang periode
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Motoris</TableHead>
              {KODE_REALISASI.map((k) => (
                <TableHead key={k} className="text-right">
                  {LABEL[k]}
                </TableHead>
              ))}
              <TableHead>Status</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {baris.map((b) => {
              const r = b.realisasi;
              return (
                <TableRow key={b.motoris.id}>
                  <TableCell>
                    <div className="font-medium">{b.motoris.nama}</div>
                    <div className="text-xs text-muted-foreground">{b.motoris.id_karyawan}</div>
                  </TableCell>
                  {KODE_REALISASI.map((k) => {
                    const t = nilaiTarget(b.target, k);
                    const v = r ? r[k] : null;
                    const kurang = v != null && t != null && t > 0 && v < t;
                    return (
                      <TableCell key={k} className="text-right tabular-nums">
                        <span className={cn("font-medium", kurang && "text-destructive")}>{formatBulat(v)}</span>
                        <span className="text-xs text-muted-foreground"> / {formatBulat(t)}</span>
                      </TableCell>
                    );
                  })}
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      {r ? (
                        <Badge className={KELAS_STATUS_KPI[r.status_kpi]}>{LABEL_STATUS_KPI[r.status_kpi]}</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Belum ada data</span>
                      )}
                      {r?.is_override && (
                        <Badge variant="outline" title={r.alasan ?? undefined}>
                          Override
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => bukaOverride(b)} disabled={ditutup || sedangProses} aria-label={`Override ${b.motoris.nama}`}>
                        <PencilLine />
                      </Button>
                      {r?.is_override && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDialog({ jenis: "batal", baris: b, alasan: "" })}
                          disabled={ditutup || sedangProses}
                          aria-label={`Batalkan override ${b.motoris.nama}`}
                        >
                          <Undo2 />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {!baris.length && (
              <TableRow>
                <TableCell colSpan={10} className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada motoris.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">Angka = realisasi / target. Merah = di bawah target. Baris override tidak ditimpa hitung ulang.</p>

      <Dialog open={!!dialog} onOpenChange={(b) => !b && !sedangProses && setDialog(null)}>
        <DialogContent>
          {dialog && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog.jenis === "override" ? "Override realisasi" : "Batalkan override"} {dialog.baris.motoris.nama}
                </DialogTitle>
                <DialogDescription>
                  {dialog.jenis === "override"
                    ? "Nilai manual tidak ditimpa hitung ulang otomatis. Status dihitung dari nilai ini terhadap target."
                    : "Realisasi akan dihitung ulang dari rekap harian."}
                </DialogDescription>
              </DialogHeader>
              {dialog.jenis === "override" && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {KODE_REALISASI.map((k) => (
                    <div key={k} className="grid gap-1">
                      <Label htmlFor={`ov-${k}`}>{LABEL[k]}</Label>
                      <Input
                        id={`ov-${k}`}
                        inputMode="numeric"
                        value={dialog.nilai[k]}
                        onChange={(e) =>
                          setDialog({ ...dialog, nilai: { ...dialog.nilai, [k]: e.target.value.replace(/\D/g, "").slice(0, 7) } })
                        }
                        className="text-right tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="alasan-realisasi">Alasan</Label>
                <Textarea id="alasan-realisasi" value={dialog.alasan} onChange={(e) => setDialog({ ...dialog, alasan: e.target.value })} maxLength={200} />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialog(null)} disabled={sedangProses}>
                  Batal
                </Button>
                <Button onClick={simpanDialog} disabled={sedangProses}>
                  {sedangProses && <Loader2 className="animate-spin" />}
                  {dialog.jenis === "override" ? "Simpan override" : "Batalkan override"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
