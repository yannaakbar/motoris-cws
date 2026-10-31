"use client";

import { usePathname, useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { tanggalValid } from "@/lib/validasi/bon-stok";

export function PemilihTanggal({ tanggal }: { tanggal: string }) {
  const router = useRouter();
  const pathname = usePathname();

  function ganti(nilai: string) {
    if (!tanggalValid(nilai) || nilai === tanggal) return;
    // Pertahankan tab & karyawan terpilih.
    const q = new URLSearchParams(window.location.search);
    q.set("tanggal", nilai);
    router.push(`${pathname}?${q}`, { scroll: false });
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="tanggal-bon">Tanggal</Label>
      <Input id="tanggal-bon" type="date" value={tanggal} onChange={(e) => ganti(e.target.value)} className="h-9 w-44" />
    </div>
  );
}
