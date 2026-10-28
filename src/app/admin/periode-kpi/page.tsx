import type { Metadata } from "next";
import { TabelPeriode } from "@/components/admin/periode/tabel-periode";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_PERIODE, type BarisPeriode } from "@/lib/validasi/periode";

export const metadata: Metadata = { title: "Periode KPI" };

export default async function HalamanPeriodeKpi() {
  await wajibPeran("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_periode_kpi")
    .select(KOLOM_PERIODE)
    .order("tahun", { ascending: false })
    .order("bulan", { ascending: false })
    .returns<BarisPeriode[]>();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Periode KPI</h1>
        <p className="text-sm text-muted-foreground">
          Periode target dan realisasi KPI. Rentang boleh lintas bulan; HK target dihitung otomatis Senin–Jumat. Hanya satu periode aktif.
        </p>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>Data periode gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : (
        <TabelPeriode data={data ?? []} hariIni={hariIniJakarta()} />
      )}
    </div>
  );
}
