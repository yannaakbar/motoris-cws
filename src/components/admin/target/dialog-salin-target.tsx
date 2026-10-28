"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { pratinjauSalin, salinTarget } from "@/app/admin/target-kpi/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { formatPeriode } from "@/lib/format";
import type { BarisPeriode } from "@/lib/validasi/periode";
import type { BarisPratinjau } from "@/lib/validasi/target";
import { RingkasanPratinjau, TabelPratinjau } from "./tabel-pratinjau";

type Props = { buka: boolean; onTutup: () => void; tujuan: BarisPeriode; semuaPeriode: BarisPeriode[] };
type Mode = "lewati" | "timpa";

const urutPeriode = (p: BarisPeriode) => p.tahun * 12 + p.bulan;

function IsiSalin({ tujuan, semuaPeriode, onTutup }: Omit<Props, "buka">) {
  const pilihan = useMemo(() => semuaPeriode.filter((p) => p.id !== tujuan.id), [semuaPeriode, tujuan.id]);
  // Default: periode tepat sebelum tujuan; bila tidak ada, periode lain yang terbaru.
  const [sumber, setSumber] = useState<string>(
    () => pilihan.filter((p) => urutPeriode(p) < urutPeriode(tujuan)).sort((a, b) => urutPeriode(b) - urutPeriode(a))[0]?.id ?? pilihan[0]?.id ?? "",
  );
  const [pratinjau, setPratinjau] = useState<{ sumber: string; baris: BarisPratinjau[] | null; pesan: string | null } | null>(null);
  const [mode, setMode] = useState<Mode>("lewati");
  const [alasan, setAlasan] = useState("");
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  useEffect(() => {
    if (!sumber) return;
    let batal = false;
    pratinjauSalin(sumber, tujuan.id).then((hasil) => {
      if (batal) return;
      setPratinjau(hasil.ok ? { sumber, baris: hasil.baris, pesan: null } : { sumber, baris: null, pesan: hasil.pesan });
    });
    return () => {
      batal = true;
    };
  }, [sumber, tujuan.id]);

  const memuat = !!sumber && pratinjau?.sumber !== sumber;
  const baris = pratinjau?.sumber === sumber ? pratinjau.baris : null;
  // Mode lewati: target yang sudah ada & berbeda ditampilkan sebagai dilewati.
  const tampil = useMemo(
    () =>
      (baris ?? []).map((b) => (mode === "lewati" && b.status === "ubah" ? { ...b, status: "dilewati" as const, keterangan: "Sudah ada" } : b)),
    [baris, mode],
  );
  const jumlahDisalin = tampil.filter((b) => b.status === "baru" || b.status === "ubah").length;
  const perluAlasan = tampil.some((b) => b.status === "ubah");

  function kirim() {
    if (perluAlasan && alasan.trim().length < 3) {
      setPesan("Isi alasan karena ada target lama yang ditimpa.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = await salinTarget({ sumber_id: sumber, tujuan_id: tujuan.id, mode, alasan });
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        return;
      }
      toast.success(hasil.pesan);
      onTutup();
    });
  }

  if (!pilihan.length) {
    return (
      <Alert>
        <AlertDescription>Belum ada periode lain untuk disalin.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="sumber" label="Salin dari periode" wajib>
          <Select value={sumber} onValueChange={setSumber} disabled={sedangProses}>
            <SelectTrigger id="sumber" className="h-10! w-full">
              <SelectValue placeholder="Pilih periode" />
            </SelectTrigger>
            <SelectContent>
              {pilihan.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {formatPeriode(p.bulan, p.tahun)} · {p.jumlah_target} target
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="mode" label="Target yang sudah ada">
          <Select value={mode} onValueChange={(v) => setMode(v as Mode)} disabled={sedangProses}>
            <SelectTrigger id="mode" className="h-10! w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="lewati">Lewati yang sudah ada</SelectItem>
              <SelectItem value="timpa">Timpa (wajib alasan)</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        KPI disalin apa adanya; HK disetel = HK target {formatPeriode(tujuan.bulan, tujuan.tahun)} ({tujuan.hk_target} hari). Karyawan nonaktif
        dilewati.
      </p>

      {memuat ? (
        <div className="space-y-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : pratinjau?.pesan ? (
        <Alert variant="destructive">
          <AlertDescription>{pratinjau.pesan}</AlertDescription>
        </Alert>
      ) : (
        <>
          <RingkasanPratinjau baris={tampil} />
          <TabelPratinjau baris={tampil} />
        </>
      )}

      {perluAlasan && (
        <Field id="alasan_salin" label="Alasan menimpa target" wajib bantuan="Satu alasan untuk seluruh salin ini; tercatat di audit log.">
          <Textarea
            id="alasan_salin"
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            rows={2}
            maxLength={200}
            placeholder="mis. Target bulan lalu dipakai ulang sesuai arahan SPV"
            disabled={sedangProses}
          />
        </Field>
      )}
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" className="h-10" onClick={onTutup} disabled={sedangProses}>
          Batal
        </Button>
        <Button className="h-10" onClick={kirim} disabled={sedangProses || memuat || !jumlahDisalin}>
          {sedangProses && <Loader2 className="animate-spin" />}
          Salin {jumlahDisalin} target
        </Button>
      </DialogFooter>
    </div>
  );
}

export function DialogSalinTarget({ buka, onTutup, ...lain }: Props) {
  return (
    <Dialog open={buka} onOpenChange={(b) => !b && onTutup()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Salin target ke {formatPeriode(lain.tujuan.bulan, lain.tujuan.tahun)}</DialogTitle>
          <DialogDescription>Periksa pratinjau sebelum menyalin.</DialogDescription>
        </DialogHeader>
        {buka && <IsiSalin {...lain} onTutup={onTutup} />}
      </DialogContent>
    </Dialog>
  );
}
