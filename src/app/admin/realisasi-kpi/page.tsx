import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { TabelRealisasi, type BarisTabelRealisasi } from "@/components/admin/realisasi/tabel-realisasi";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_PERIODE, type BarisPeriode } from "@/lib/validasi/periode";
import { KOLOM_REALISASI, type BarisRealisasi } from "@/lib/validasi/realisasi";
import { KOLOM_TARGET, type BarisTarget } from "@/lib/validasi/target";

export const metadata: Metadata = { title: "Realisasi KPI" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Motoris = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };

export default async function HalamanRealisasiKpi({ searchParams }: { searchParams: Promise<{ periode?: string | string[] }> }) {
  await wajibPeran("admin");
  const { periode: param } = await searchParams;
  const supabase = await createClient();

  const [daftarPeriode, motoris] = await Promise.all([
    supabase.from("v_periode_kpi").select(KOLOM_PERIODE).order("tahun", { ascending: false }).order("bulan", { ascending: false }).returns<BarisPeriode[]>(),
    supabase.from("profiles").select("id, id_karyawan, nama, status").eq("role", "motoris").order("nama").returns<Motoris[]>(),
  ]);

  const judul = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Realisasi KPI</h1>
      <p className="text-sm text-muted-foreground">
        Dihitung otomatis dari rekap harian. EC, Omset, Call = rata-rata per HK aktual (dibulatkan); Kopi = total. Status dari KPI penentu.
      </p>
    </div>
  );

  if (daftarPeriode.error || motoris.error) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data realisasi gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const idDiminta = typeof param === "string" && UUID.test(param) ? param : null;
  const periode =
    daftarPeriode.data.find((p) => p.id === idDiminta) ?? daftarPeriode.data.find((p) => p.status === "aktif") ?? daftarPeriode.data[0] ?? null;

  if (!periode) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert>
          <AlertTitle>Belum ada periode KPI</AlertTitle>
          <AlertDescription>
            <Button asChild size="sm" className="mt-2">
              <Link href="/admin/periode-kpi">Buka Periode KPI</Link>
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const [target, realisasi] = await Promise.all([
    supabase.from("target_kpi").select(KOLOM_TARGET).eq("periode_id", periode.id).is("dihapus_pada", null).returns<BarisTarget[]>(),
    supabase.from("realisasi_kpi").select(KOLOM_REALISASI).eq("periode_id", periode.id).returns<BarisRealisasi[]>(),
  ]);
  if (target.error || realisasi.error) {
    return (
      <div className="space-y-4">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Data realisasi gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  // Baris = motoris yang punya target atau realisasi; motoris aktif tanpa keduanya tetap tampil (belum ada data).
  const petaTarget = new Map(target.data.map((t) => [t.karyawan_id, t]));
  const petaRealisasi = new Map(realisasi.data.map((r) => [r.karyawan_id, r]));
  const baris: BarisTabelRealisasi[] = motoris.data
    .filter((m) => m.status === "aktif" || petaTarget.has(m.id) || petaRealisasi.has(m.id))
    .map((m) => ({ motoris: m, target: petaTarget.get(m.id) ?? null, realisasi: petaRealisasi.get(m.id) ?? null }));

  return (
    <div className="space-y-4">
      {judul}
      {periode.status === "ditutup" && (
        <Alert>
          <Lock />
          <AlertTitle>Periode ditutup</AlertTitle>
          <AlertDescription>Realisasi periode ini dikunci: hitung ulang dan override tidak bisa dilakukan.</AlertDescription>
        </Alert>
      )}
      <TabelRealisasi key={periode.id} periode={periode} semuaPeriode={daftarPeriode.data} baris={baris} />
    </div>
  );
}
