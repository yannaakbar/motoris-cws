import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { TabelTarget } from "@/components/admin/target/tabel-target";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_PERIODE, type BarisPeriode } from "@/lib/validasi/periode";
import { KOLOM_TARGET, type BarisMotoris, type BarisTarget } from "@/lib/validasi/target";

export const metadata: Metadata = { title: "Target KPI" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function HalamanTargetKpi({ searchParams }: { searchParams: Promise<{ periode?: string | string[] }> }) {
  await wajibPeran("admin");
  const { periode: param } = await searchParams;
  const supabase = await createClient();

  const [daftarPeriode, daftarMotoris] = await Promise.all([
    supabase
      .from("v_periode_kpi")
      .select(KOLOM_PERIODE)
      .order("tahun", { ascending: false })
      .order("bulan", { ascending: false })
      .returns<BarisPeriode[]>(),
    supabase
      .from("profiles")
      .select("id, id_karyawan, nama")
      .eq("role", "motoris")
      .eq("status", "aktif")
      .order("nama")
      .returns<BarisMotoris[]>(),
  ]);

  const judul = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Target KPI</h1>
      <p className="text-sm text-muted-foreground">
        Target per motoris per periode. EC, Omset, dan Call = rata-rata per hari; Kopi = total periode; HK = hari kerja.
      </p>
    </div>
  );

  if (daftarPeriode.error || daftarMotoris.error) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data target gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const semuaPeriode = daftarPeriode.data;
  const idDiminta = typeof param === "string" && UUID.test(param) ? param : null;
  const periode =
    semuaPeriode.find((p) => p.id === idDiminta) ?? semuaPeriode.find((p) => p.status === "aktif") ?? semuaPeriode[0] ?? null;

  if (!periode) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert>
          <AlertTitle>Belum ada periode KPI</AlertTitle>
          <AlertDescription>
            <p>Buat periode lebih dulu sebelum mengisi target.</p>
            <Button asChild size="sm" className="mt-2">
              <Link href="/admin/periode-kpi">Buka Periode KPI</Link>
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const { data: target, error } = await supabase
    .from("target_kpi")
    .select(`${KOLOM_TARGET}, diubah_pada`)
    .eq("periode_id", periode.id)
    .is("dihapus_pada", null)
    .returns<(BarisTarget & { diubah_pada: string })[]>();

  // Kunci berubah setiap kali data target berubah → isian tabel di-reset dari server setelah simpan.
  const versi = `${periode.id}:${target?.length ?? 0}:${(target ?? []).reduce((m, t) => (t.diubah_pada > m ? t.diubah_pada : m), "")}`;

  return (
    <div className="space-y-4">
      {judul}
      {periode.status === "ditutup" && (
        <Alert>
          <Lock />
          <AlertTitle>Periode ditutup</AlertTitle>
          <AlertDescription>Target periode ini hanya bisa dilihat. Buka kembali lewat menu Periode KPI bila perlu koreksi.</AlertDescription>
        </Alert>
      )}
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>Data target gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : (
        <TabelTarget key={versi} periode={periode} semuaPeriode={semuaPeriode} motoris={daftarMotoris.data} target={target} />
      )}
    </div>
  );
}
