"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatBulat, formatRupiah, formatTanggal } from "@/lib/format";
import type { RingkasanRekap } from "@/lib/validasi/rekap";

export type HasilDialog = { ok: true; ringkasan: RingkasanRekap | null } | { ok: false; pesan: string };

function BarisRingkasan({ label, nilai }: { label: string; nilai: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground tabular-nums">{nilai}</dd>
    </div>
  );
}

/** Hasil kirim rekap dari server. Tombol memakai Cancel karena Radix memfokuskan Cancel saat dialog terbuka. */
export function DialogHasilRekap({ hasil, onTutup }: { hasil: HasilDialog | null; onTutup: () => void }) {
  return (
    <AlertDialog open={!!hasil} onOpenChange={(buka) => !buka && onTutup()}>
      {hasil && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className={hasil.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>
              {hasil.ok ? <CheckCircle2 /> : <XCircle />}
            </AlertDialogMedia>
            <AlertDialogTitle>{!hasil.ok ? "Rekap gagal disimpan" : hasil.ringkasan?.diperbarui ? "Rekap diperbarui" : "Rekap tersimpan"}</AlertDialogTitle>
            {!hasil.ok ? (
              <AlertDialogDescription className="break-words">{hasil.pesan}</AlertDialogDescription>
            ) : hasil.ringkasan ? (
              <AlertDialogDescription asChild>
                <dl className="w-full divide-y text-left">
                  <BarisRingkasan label="Tanggal" nilai={formatTanggal(hasil.ringkasan.tanggal)} />
                  <BarisRingkasan label="Call" nilai={formatBulat(hasil.ringkasan.call)} />
                  <BarisRingkasan label="Total QTY rokok" nilai={formatBulat(hasil.ringkasan.total_qty_rokok)} />
                  <BarisRingkasan label="Total nominal rokok" nilai={formatRupiah(hasil.ringkasan.total_nominal_rokok)} />
                  <BarisRingkasan label="Setoran tunai Gonusa" nilai={formatRupiah(hasil.ringkasan.tunai_gonusa)} />
                </dl>
              </AlertDialogDescription>
            ) : (
              <AlertDialogDescription>Ringkasan belum bisa dimuat. Periksa isian pada form.</AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default" className="h-11 text-base">
              {hasil.ok ? "OK" : "Tutup"}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
