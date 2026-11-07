import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FormOutlet } from "@/components/admin/outlet/form-outlet";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatSaranOutlet } from "@/lib/outlet/saran";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tambah outlet" };

export default async function HalamanTambahOutlet() {
  await wajibPeran("admin");
  const saran = await muatSaranOutlet(await createClient());

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Button asChild variant="ghost" className="-ml-2 h-11 md:h-9">
        <Link href="/admin/outlet">
          <ArrowLeft /> Daftar outlet
        </Link>
      </Button>
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Tambah outlet</h1>
        <p className="text-sm text-muted-foreground">Foto bisa diambil setelah outlet tersimpan.</p>
      </div>
      <FormOutlet outlet={null} saranZona={saran.zona} saranSektor={saran.sektor} />
    </div>
  );
}
