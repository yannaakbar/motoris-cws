"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Tombol cetak (tidak ikut tercetak); otomatis membuka dialog cetak bila `otomatis`. */
export function TombolCetak({ otomatis = false }: { otomatis?: boolean }) {
  useEffect(() => {
    if (!otomatis) return;
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [otomatis]);
  return (
    <Button onClick={() => window.print()} className="print:hidden">
      <Printer /> Cetak
    </Button>
  );
}
