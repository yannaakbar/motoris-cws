import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { TabelInsentif, type MotorisInsentif } from "@/components/admin/insentif/tabel-insentif";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KOMPONEN_INSENTIF, KPI_KOMPONEN, KOLOM_INSENTIF, type BarisInsentif, type KomponenInsentif } from "@/lib/validasi/insentif";
import { KOLOM_PERIODE, type BarisPeriode } from "@/lib/validasi/periode";

export const metadata: Metadata = { title: "Insentif" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BarisAturan = { periode_id: string | null; kpi: string; nominal: number };

export default async function HalamanInsentif({ searchParams }: { searchParams: Promise<{ periode?: string | string[] }> }) {
  await wajibPeran("admin");
  const { periode: param } = await searchParams;
  const supabase = await createClient();

  const [daftarPeriode, motoris] = await Promise.all([
    supabase.from("v_periode_kpi").select(KOLOM_PERIODE).order("tahun", { ascending: false }).order("bulan", { ascending: false }).returns<BarisPeriode[]>(),
    supabase.from("profiles").select("id, id_karyawan, nama, status").eq("role", "motoris").order("nama").returns<MotorisInsentif[]>(),
  ]);

  const judul = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Insentif</h1>
      <p className="text-sm text-muted-foreground">
        Dihitung dari realisasi KPI dan aturan insentif. GUGUR atau target tidak ada = semua komponen 0.
      </p>
    </div>
  );

  const galat = (
    <div className="space-y-4">
      {judul}
      <Alert variant="destructive">
        <AlertDescription>Data insentif gagal dimuat. Muat ulang halaman.</AlertDescription>
      </Alert>
    </div>
  );
  if (daftarPeriode.error || motoris.error) return galat;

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

  const [insentif, realisasi, aturan] = await Promise.all([
    supabase.from("v_insentif").select(KOLOM_INSENTIF).eq("periode_id", periode.id).returns<BarisInsentif[]>(),
    supabase.from("realisasi_kpi").select("karyawan_id").eq("periode_id", periode.id).returns<{ karyawan_id: string }[]>(),
    supabase.from("aturan_insentif").select("periode_id, kpi, nominal").or(`periode_id.is.null,periode_id.eq.${periode.id}`).returns<BarisAturan[]>(),
  ]);
  if (insentif.error || realisasi.error || aturan.error) return galat;
  const hariIni = hariIniJakarta();

  // Kolom komponen tampil bila nominal aturan efektif > 0 atau ada baris yang nilainya > 0 (digenerate dengan aturan lama).
  const nominalEfektif = (kpi: string) =>
    Number(aturan.data.find((a) => a.periode_id === periode.id && a.kpi === kpi)?.nominal ?? aturan.data.find((a) => a.periode_id === null && a.kpi === kpi)?.nominal ?? 0);
  const kolom: KomponenInsentif[] = KOMPONEN_INSENTIF.filter(
    (k) => nominalEfektif(KPI_KOMPONEN[k]) > 0 || insentif.data.some((b) => Number(b[k]) > 0),
  );

  const belumSelesai = periode.tgl_selesai >= hariIni;

  return (
    <div className="space-y-4">
      {judul}
      {belumSelesai && (
        <Alert className="border-warning">
          <TriangleAlert className="text-warning" />
          <AlertTitle>Periode belum selesai</AlertTitle>
          <AlertDescription>Insentif bisa berubah sampai periode berakhir; tandai dibayar baru bisa setelah periode selesai.</AlertDescription>
        </Alert>
      )}
      <TabelInsentif
        key={periode.id}
        periode={periode}
        semuaPeriode={daftarPeriode.data}
        motoris={motoris.data}
        punyaRealisasi={realisasi.data.map((r) => r.karyawan_id)}
        baris={insentif.data}
        kolom={kolom}
        hariIni={hariIni}
        belumSelesai={belumSelesai}
      />
    </div>
  );
}
