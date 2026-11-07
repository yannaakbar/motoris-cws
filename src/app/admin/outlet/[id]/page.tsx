import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FormOutlet } from "@/components/admin/outlet/form-outlet";
import { FotoOutlet } from "@/components/admin/outlet/foto-outlet";
import { RiwayatCekOutlet, type BarisRiwayatCek } from "@/components/admin/outlet/riwayat-cek-outlet";
import { StatusOutlet } from "@/components/admin/outlet/status-outlet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatSaranOutlet } from "@/lib/outlet/saran";
import { buatUrlLihat } from "@/lib/r2/foto";
import { r2Siap } from "@/lib/r2/klien";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_DETAIL_OUTLET, skemaIdOutlet, type DetailOutlet } from "@/lib/validasi/outlet";

export const metadata: Metadata = { title: "Detail outlet" };

export default async function HalamanDetailOutlet({ params }: { params: Promise<{ id: string }> }) {
  await wajibPeran("admin");
  const { id } = await params;
  if (!skemaIdOutlet.safeParse(id).success) notFound();

  const supabase = await createClient();
  const [outletQ, riwayatQ, saran] = await Promise.all([
    supabase.from("outlet").select(KOLOM_DETAIL_OUTLET).eq("id", id).maybeSingle<DetailOutlet>(),
    // Riwayat cek outlet (modul 4.15); kosong sampai modul itu dipakai.
    supabase
      .from("cek_outlet_item")
      .select("id, status, catatan_temuan, dicek_pada, cek_outlet(nama, tanggal_rencana)")
      .eq("outlet_id", id)
      .not("dicek_pada", "is", null)
      .order("dicek_pada", { ascending: false })
      .limit(20)
      .returns<BarisRiwayatCek[]>(),
    muatSaranOutlet(supabase),
  ]);

  if (outletQ.error) {
    console.error("[outlet] detail gagal", { code: outletQ.error.code, message: outletQ.error.message });
    return (
      <Alert variant="destructive">
        <AlertDescription>Data outlet gagal dimuat. Muat ulang halaman.</AlertDescription>
      </Alert>
    );
  }
  const outlet = outletQ.data;
  if (!outlet) notFound();

  const siap = r2Siap();
  const urlFoto = siap && outlet.foto_path ? await buatUrlLihat(outlet.foto_path) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Button asChild variant="ghost" className="-ml-2 h-11 md:h-9">
        <Link href="/admin/outlet">
          <ArrowLeft /> Daftar outlet
        </Link>
      </Button>
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{outlet.nama_outlet}</h1>
        <p className="text-sm text-muted-foreground">
          {[outlet.kode_outlet, outlet.zona, outlet.sektor].filter(Boolean).join(" · ") || "Tanpa kode"}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="order-2 space-y-4 lg:order-1">
          <Card>
            <CardHeader>
              <CardTitle>Data outlet</CardTitle>
            </CardHeader>
            <CardContent>
              <FormOutlet key={outlet.diubah_pada} outlet={outlet} saranZona={saran.zona} saranSektor={saran.sektor} />
            </CardContent>
          </Card>
          <RiwayatCekOutlet data={riwayatQ.data ?? []} galat={!!riwayatQ.error} />
        </div>
        <div className="order-1 space-y-4 lg:order-2">
          <Card>
            <CardHeader>
              <CardTitle>Foto</CardTitle>
            </CardHeader>
            <CardContent>
              <FotoOutlet key={outlet.foto_path ?? "kosong"} outletId={outlet.id} urlFoto={urlFoto} r2Siap={siap} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Status</CardTitle>
            </CardHeader>
            <CardContent>
              <StatusOutlet outlet={outlet} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
