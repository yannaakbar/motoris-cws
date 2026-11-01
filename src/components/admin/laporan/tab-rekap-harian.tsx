"use client";

import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAKS_HARI_REKAP, skemaRentang } from "@/lib/validasi/laporan";

export function TabRekapHarian({ hariIni }: { hariIni: string }) {
  const [mulai, setMulai] = useState(hariIni);
  const [selesai, setSelesai] = useState(hariIni);
  const cek = skemaRentang.safeParse({ mulai, selesai });
  const galat = cek.success ? null : (cek.error.issues[0]?.message ?? "Rentang tidak valid");
  const href = `/admin/laporan/excel/rekap-harian?mulai=${mulai}&selesai=${selesai}`;

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-base">Export Excel Rekap Harian</CardTitle>
        <p className="text-sm text-muted-foreground">
          Satu sheet per tanggal kerja (nama sheet = tanggal); Sabtu/Minggu dilewati. Kolom: Nama, Call, P1, P2, lalu EC/QTY/Q/Nominal per produk rokok aktif, EC/QTY
          Kopi & Gonusa. Motoris yang belum rekap = 0. Maks. {MAKS_HARI_REKAP} hari.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="rh-mulai">Dari tanggal</Label>
            <Input id="rh-mulai" type="date" value={mulai} max={hariIni} onChange={(e) => setMulai(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rh-selesai">Sampai tanggal</Label>
            <Input id="rh-selesai" type="date" value={selesai} max={hariIni} onChange={(e) => setSelesai(e.target.value)} aria-invalid={!!galat || undefined} />
          </div>
        </div>
        {galat && <p className="text-sm text-destructive">{galat}</p>}
        {galat ? (
          <Button disabled>
            <FileSpreadsheet /> Unduh Excel
          </Button>
        ) : (
          <Button asChild>
            <a href={href}>
              <FileSpreadsheet /> Unduh Excel
            </a>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
