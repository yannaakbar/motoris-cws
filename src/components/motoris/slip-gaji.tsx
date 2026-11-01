"use client";

import { useState, useTransition } from "react";
import { ChevronDown, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { unduhSlipSaya } from "@/app/motoris/akun/actions";
import { RincianSlip } from "@/components/slip/rincian-slip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPeriode, formatRupiah, formatTanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BarisSlip } from "@/lib/validasi/slip";

/** Daftar slip gaji yang sudah dibayar (RLS: hanya milik sendiri). */
export function SlipGajiMotoris({ slip }: { slip: BarisSlip[] }) {
  const [terbuka, setTerbuka] = useState<string | null>(null);
  const [mengunduh, setMengunduh] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function unduh(id: string) {
    setMengunduh(id);
    mulai(async () => {
      const hasil = await unduhSlipSaya(id);
      if (!hasil.ok || !hasil.url) {
        toast.error(hasil.pesan);
        return;
      }
      window.location.href = hasil.url;
    });
  }

  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle className="text-base">Slip gaji</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {slip.length === 0 ? (
          <p className="px-6 text-sm text-muted-foreground">Belum ada slip gaji yang dibayar.</p>
        ) : (
          <ul className="divide-y">
            {slip.map((s) => {
              const buka = terbuka === s.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center justify-between gap-3 px-6 py-2 text-left"
                    aria-expanded={buka}
                    onClick={() => setTerbuka(buka ? null : s.id)}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{formatPeriode(s.bulan, s.tahun)}</span>
                      <span className="block text-xs text-muted-foreground">Dibayar {formatTanggal(s.dibayar_pada)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums">{formatRupiah(s.diterima)}</span>
                      <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", buka && "rotate-180")} />
                    </span>
                  </button>
                  {buka && (
                    <div className="space-y-3 px-6 pb-4">
                      <p className="text-xs text-muted-foreground">
                        {s.nomor_slip} · Hari kerja {s.hk_aktual} / {s.hk_target}
                      </p>
                      <RincianSlip slip={s} />
                      {s.sumber === "migrasi" ? (
                        <p className="text-xs text-muted-foreground">Arsip sistem lama (v1.3), tanpa PDF.</p>
                      ) : (
                        <Button className="h-11 w-full" onClick={() => unduh(s.id)} disabled={sedangProses || !s.pdf_path}>
                          {sedangProses && mengunduh === s.id ? <Loader2 className="animate-spin" /> : <Download />}
                          {s.pdf_path ? "Unduh PDF" : "PDF belum tersedia"}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
