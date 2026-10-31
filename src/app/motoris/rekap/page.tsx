import type { Metadata } from "next";
import { CalendarDays, CalendarX2, PackageX } from "lucide-react";
import { FormRekapMotoris } from "@/components/motoris/form-rekap-motoris";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatTanggal, hariIniJakarta } from "@/lib/format";
import { muatFormRekap } from "@/lib/rekap/muat-form";
import { createClient } from "@/lib/supabase/server";
import { hariLibur } from "@/lib/validasi/bon-stok";

export const metadata: Metadata = { title: "Rekap Harian" };

export default async function HalamanRekap() {
  await wajibPeran("motoris");
  const tanggal = hariIniJakarta();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const karyawanId = auth.user?.id ?? "";

  const judul = (
    <div>
      <h1 className="text-lg font-semibold">Rekap harian</h1>
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <CalendarDays className="size-4" />
        {formatTanggal(tanggal)}
      </p>
    </div>
  );

  // Keputusan No. 11: Sabtu/Minggu tidak ada rekap.
  if (hariLibur(tanggal)) {
    return (
      <div className="space-y-3">
        {judul}
        <Alert>
          <CalendarX2 />
          <AlertTitle>Hari ini bukan hari kerja</AlertTitle>
          <AlertDescription>Rekap hanya bisa diisi Senin–Jumat.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const form = karyawanId ? await muatFormRekap(supabase, karyawanId, tanggal) : null;
  if (!form) {
    return (
      <div className="space-y-3">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data rekap gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {judul}
      {!form.produk.length && (
        <Alert className="border-warning">
          <PackageX className="text-warning" />
          <AlertTitle>Belum ada bon hari ini, hubungi admin</AlertTitle>
          <AlertDescription>QTY produk baru bisa diisi setelah admin membuatkan bon stok untukmu.</AlertDescription>
        </Alert>
      )}
      {form.rekapId && (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">Rekap hari ini sudah terkirim. Ubah isian lalu kirim lagi untuk memperbaiki.</p>
      )}
      <FormRekapMotoris
        key={form.rekapId ?? "baru"}
        produk={form.produk}
        nplus={form.nplus}
        awal={form.awal}
        kunciDraft={`rekap:${karyawanId}:${tanggal}`}
      />
    </div>
  );
}
