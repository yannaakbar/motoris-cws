import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRange, TriangleAlert } from "lucide-react";
import { GridTargetKpi } from "@/components/motoris/kartu-target-kpi";
import { RiwayatInsentif } from "@/components/motoris/riwayat-insentif";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatRiwayatInsentif } from "@/lib/dashboard/insentif";
import { formatPeriode, formatTanggal } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_REALISASI, type BarisRealisasi } from "@/lib/validasi/realisasi";
import { KOLOM_TARGET, targetTidakLengkap, type BarisTarget } from "@/lib/validasi/target";

export const metadata: Metadata = { title: "KPI" };

type PeriodeAktif = { id: string; bulan: number; tahun: number; tgl_mulai: string; tgl_selesai: string; hk_target: number };

export default async function HalamanKpi() {
  await wajibPeran("motoris");
  const supabase = await createClient();

  const [{ data: periode, error }, riwayat] = await Promise.all([
    supabase.from("periode_kpi").select("id, bulan, tahun, tgl_mulai, tgl_selesai, hk_target").eq("status", "aktif").maybeSingle<PeriodeAktif>(),
    muatRiwayatInsentif(supabase).catch(() => null),
  ]);

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Data KPI gagal dimuat. Tarik ke bawah atau muat ulang halaman.</AlertDescription>
      </Alert>
    );
  }

  if (!periode) {
    return (
      <div className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>KPI</CardTitle>
            <CardDescription>Belum ada periode KPI yang aktif. Hubungi admin.</CardDescription>
          </CardHeader>
        </Card>
        <RiwayatInsentif riwayat={riwayat} />
      </div>
    );
  }

  // RLS: motoris hanya melihat target miliknya yang belum dihapus (maksimal satu per periode).
  const { data: target, error: galatTarget } = await supabase
    .from("target_kpi")
    .select(KOLOM_TARGET)
    .eq("periode_id", periode.id)
    .is("dihapus_pada", null)
    .maybeSingle<BarisTarget>();
  const { data: realisasi } = await supabase
    .from("realisasi_kpi")
    .select(KOLOM_REALISASI)
    .eq("periode_id", periode.id)
    .maybeSingle<BarisRealisasi>();

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-semibold">Target KPI {formatPeriode(periode.bulan, periode.tahun)}</h1>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarRange className="size-4" />
          {formatTanggal(periode.tgl_mulai)} – {formatTanggal(periode.tgl_selesai)} · {periode.hk_target} HK
        </p>
      </div>

      {galatTarget ? (
        <Alert variant="destructive">
          <AlertDescription>Target gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : !target ? (
        <Alert className="border-warning">
          <TriangleAlert className="text-warning" />
          <AlertTitle>Target belum diisi</AlertTitle>
          <AlertDescription>Admin belum mengisi target kamu untuk periode ini.</AlertDescription>
        </Alert>
      ) : (
        <>
          {targetTidakLengkap(target) && (
            <Alert className="border-warning">
              <TriangleAlert className="text-warning" />
              <AlertTitle>Target belum lengkap</AlertTitle>
              <AlertDescription>Target Call, Kopi, atau HK masih 0. Hubungi admin.</AlertDescription>
            </Alert>
          )}
          <GridTargetKpi target={target} realisasi={realisasi} />
        </>
      )}

      <Card className="border-dashed">
        <CardContent className="py-4 text-center text-sm text-muted-foreground">
          {realisasi
            ? `Realisasi = rata-rata per hari dari ${realisasi.hk_aktual} HK aktual (Kopi = total). `
            : "Realisasi tampil setelah rekap pertama periode ini. "}
          <Link href="/motoris" className="text-foreground underline underline-offset-2">
            Lihat achievement & sisa HK
          </Link>
        </CardContent>
      </Card>

      <RiwayatInsentif riwayat={riwayat} />
    </div>
  );
}
