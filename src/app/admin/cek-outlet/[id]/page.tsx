import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DetailCekOutlet } from "@/components/admin/cek-outlet/detail-cek";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { r2Siap } from "@/lib/r2/klien";
import { createClient } from "@/lib/supabase/server";
import { skemaUuid, type DetailCek } from "@/lib/validasi/cek-outlet";

export const metadata: Metadata = { title: "Detail cek outlet" };

export default async function HalamanDetailCek({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await wajibPeran("admin");
  const { id } = await params;
  if (!skemaUuid.safeParse(id).success) notFound();
  const tab = (await searchParams).tab === "daftar" ? "daftar" : "peta";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("detail_cek_outlet", { p_cek_id: id });
  if (error?.code === "P0002") notFound();
  if (error) console.error("[cek-outlet] detail_cek_outlet gagal", { code: error.code, message: error.message });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Button asChild variant="ghost" className="-ml-2 h-11 md:h-9">
        <Link href="/admin/cek-outlet">
          <ArrowLeft /> Daftar cek
        </Link>
      </Button>
      {data ? (
        <DetailCekOutlet data={data as DetailCek} tabAwal={tab} r2Siap={r2Siap()} />
      ) : (
        <Alert variant="destructive">
          <AlertDescription>Daftar cek gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
