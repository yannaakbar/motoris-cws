import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FormBuatCek } from "@/components/admin/cek-outlet/form-buat-cek";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { InfoOutlet } from "@/lib/validasi/outlet";

export const metadata: Metadata = { title: "Buat daftar cek" };

export default async function HalamanBuatCek() {
  await wajibPeran("admin");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("info_outlet");
  if (error) console.error("[cek-outlet] info_outlet gagal", { code: error.code, message: error.message });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Button asChild variant="ghost" className="-ml-2 h-11 md:h-9">
        <Link href="/admin/cek-outlet">
          <ArrowLeft /> Daftar cek
        </Link>
      </Button>
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Buat daftar cek</h1>
        <p className="text-sm text-muted-foreground">Pilih outlet aktif bertitik GPS, maksimal 100 per daftar.</p>
      </div>
      {data ? (
        <FormBuatCek info={data as InfoOutlet} hariIni={hariIniJakarta()} />
      ) : (
        <Alert variant="destructive">
          <AlertDescription>Data outlet gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
