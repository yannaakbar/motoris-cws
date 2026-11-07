import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FormTambahOutlet } from "@/components/admin/cek-outlet/form-buat-cek";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { skemaUuid, type DetailCek } from "@/lib/validasi/cek-outlet";
import type { InfoOutlet } from "@/lib/validasi/outlet";

export const metadata: Metadata = { title: "Tambah outlet ke daftar cek" };

export default async function HalamanTambahOutletCek({ params }: { params: Promise<{ id: string }> }) {
  await wajibPeran("admin");
  const { id } = await params;
  if (!skemaUuid.safeParse(id).success) notFound();

  const supabase = await createClient();
  const [detailQ, infoQ] = await Promise.all([
    supabase.rpc("detail_cek_outlet", { p_cek_id: id }),
    supabase.rpc("info_outlet"),
  ]);
  if (detailQ.error?.code === "P0002") notFound();
  const detail = detailQ.data as DetailCek | null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Button asChild variant="ghost" className="-ml-2 h-11 md:h-9">
        <Link href={`/admin/cek-outlet/${id}?tab=daftar`}>
          <ArrowLeft /> Kembali ke daftar
        </Link>
      </Button>
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Tambah outlet</h1>
        {detail && <p className="text-sm text-muted-foreground">{detail.cek.nama}</p>}
      </div>
      {!detail || !infoQ.data ? (
        <Alert variant="destructive">
          <AlertDescription>Data gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : detail.cek.status === "selesai" ? (
        <Alert>
          <AlertDescription>Daftar cek sudah selesai. Buka kembali daftar dulu untuk menambah outlet.</AlertDescription>
        </Alert>
      ) : (
        <FormTambahOutlet cekId={id} info={infoQ.data as InfoOutlet} sudahAda={detail.item.map((i) => i.outlet.id)} />
      )}
    </div>
  );
}
