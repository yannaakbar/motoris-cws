"use client";

import { useEffect, useState, useTransition } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { perpanjangSesi } from "@/lib/auth/actions";
import { PATH_LOGIN, PERINGATAN_SEBELUM_MS } from "@/lib/auth/konstanta";

function formatSisa(ms: number): string {
  const totalDetik = Math.max(0, Math.floor(ms / 1000));
  const menit = Math.floor(totalDetik / 60);
  const detik = totalDetik % 60;
  return `${menit}:${detik.toString().padStart(2, "0")}`;
}

/**
 * Hitung mundur sesi 8 jam. Menerima sisa waktu dari server (bukan jam HP)
 * agar tidak terpengaruh jam perangkat yang salah.
 */
export function PeringatanSesi({ sisaMs }: { sisaMs: number }) {
  // Batas waktu dihitung dari jam browser + sisa menurut server.
  // Layout memberi `key` baru bila data sesi berubah sehingga komponen dipasang ulang.
  const [batas, setBatas] = useState(() => Date.now() + sisaMs);
  const [sisa, setSisa] = useState<number | null>(null);
  const [sedangProses, mulaiTransisi] = useTransition();

  useEffect(() => {
    const detak = () => setSisa(batas - Date.now());
    detak();
    const id = window.setInterval(detak, 1000);
    return () => window.clearInterval(id);
  }, [batas]);

  useEffect(() => {
    if (sisa !== null && sisa <= 0) {
      window.location.assign(`${PATH_LOGIN}?alasan=kedaluwarsa`);
    }
  }, [sisa]);

  if (sisa === null || sisa > PERINGATAN_SEBELUM_MS || sisa <= 0) return null;

  const tetapAktif = () =>
    mulaiTransisi(async () => {
      const sisaBaru = await perpanjangSesi();
      if (sisaBaru === null) {
        window.location.assign(`${PATH_LOGIN}?alasan=tidak_ada`);
        return;
      }
      setBatas(Date.now() + sisaBaru);
    });

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-warning bg-warning px-4 py-2 text-warning-foreground"
    >
      <p className="flex items-center gap-2 text-sm">
        <Clock className="size-4 shrink-0" />
        Sesi Anda akan berakhir dalam
        <span className="font-semibold tabular-nums">{formatSisa(sisa)}</span>
      </p>
      <Button size="sm" onClick={tetapAktif} disabled={sedangProses}>
        {sedangProses ? "Memperpanjang..." : "Tetap aktif"}
      </Button>
    </div>
  );
}
