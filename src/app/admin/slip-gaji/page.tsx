import type { Metadata } from "next";
import { KartuPeriodeGaji } from "@/components/admin/slip/kartu-periode-gaji";
import { TabelSlip, type MotorisSlip } from "@/components/admin/slip/tabel-slip";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_SLIP, type BarisSlip, type InfoPeriodeGaji } from "@/lib/validasi/slip";

export const metadata: Metadata = { title: "Slip Gaji" };

function angka(param: string | string[] | undefined, min: number, maks: number): number | null {
  if (typeof param !== "string" || !/^\d{1,4}$/.test(param)) return null;
  const n = Number(param);
  return n >= min && n <= maks ? n : null;
}

export default async function HalamanSlipGaji({
  searchParams,
}: {
  searchParams: Promise<{ bulan?: string | string[]; tahun?: string | string[] }>;
}) {
  await wajibPeran("admin");
  const param = await searchParams;
  const hariIni = hariIniJakarta();
  const bulan = angka(param.bulan, 1, 12) ?? Number(hariIni.slice(5, 7));
  const tahun = angka(param.tahun, 2020, 2100) ?? Number(hariIni.slice(0, 4));

  const supabase = await createClient();
  const [info, slip, motoris, parameter] = await Promise.all([
    supabase.rpc("info_periode_gaji", { p_bulan: bulan, p_tahun: tahun }),
    supabase.from("v_slip_gaji").select(KOLOM_SLIP).eq("bulan", bulan).eq("tahun", tahun).order("nama").returns<BarisSlip[]>(),
    supabase.from("profiles").select("id, id_karyawan, nama, status").eq("role", "motoris").order("nama").returns<MotorisSlip[]>(),
    supabase.rpc("parameter_gaji_untuk_bulan", { p_bulan: bulan, p_tahun: tahun }),
  ]);

  const judul = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Slip Gaji</h1>
      <p className="text-sm text-muted-foreground">
        Gaji pokok, bensin, makan = tarif harian × HK aktual periode gaji. Insentif = insentif periode KPI bulan sebelumnya.
      </p>
    </div>
  );

  if (info.error || slip.error || motoris.error || parameter.error) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data slip gaji gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const periode = info.data as InfoPeriodeGaji;
  return (
    <div className="space-y-4">
      {judul}
      <KartuPeriodeGaji key={`${bulan}-${tahun}-${JSON.stringify(periode)}`} periode={periode} />
      <TabelSlip
        key={`${bulan}-${tahun}`}
        bulan={bulan}
        tahun={tahun}
        periode={periode}
        baris={slip.data}
        motoris={motoris.data}
        adaParameter={!!parameter.data}
        hariIni={hariIni}
      />
    </div>
  );
}
