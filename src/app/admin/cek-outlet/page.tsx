import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { KartuDaftarCek } from "@/components/admin/cek-outlet/kartu-daftar-cek";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { LABEL_STATUS_CEK, STATUS_CEK, type RingkasCek, type StatusCek } from "@/lib/validasi/cek-outlet";
import { cn } from "cn";

export const metadata: Metadata = { title: "Cek Outlet" };

export default async function HalamanCekOutlet({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await wajibPeran("admin");
  const mentah = (await searchParams).status;
  const nilai = Array.isArray(mentah) ? mentah[0] : mentah;
  const status = (STATUS_CEK as readonly string[]).includes(nilai ?? "") ? (nilai as StatusCek) : null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("daftar_cek_outlet", { p_status: status });
  if (error) console.error("[cek-outlet] daftar_cek_outlet gagal", { code: error.code, message: error.message });
  const daftar = (data as RingkasCek[] | null) ?? [];

  const filter: { id: StatusCek | null; label: string }[] = [
    { id: null, label: "Semua" },
    ...STATUS_CEK.map((s) => ({ id: s, label: LABEL_STATUS_CEK[s] })),
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Cek Outlet</h1>
          <p className="text-sm text-muted-foreground">Daftar outlet yang diperiksa di lapangan. Tidak memengaruhi KPI.</p>
        </div>
        <Button asChild className="h-11 md:h-9">
          <Link href="/admin/cek-outlet/baru">
            <Plus /> Buat daftar cek
          </Link>
        </Button>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Filter status">
        {filter.map((f) => (
          <Link
            key={f.label}
            href={f.id ? `/admin/cek-outlet?status=${f.id}` : "/admin/cek-outlet"}
            scroll={false}
            aria-current={status === f.id ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-4 text-sm font-medium transition-colors md:h-10",
              status === f.id ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>Daftar cek gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : daftar.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {status ? "Tidak ada daftar cek dengan status ini." : "Belum ada daftar cek. Buat daftar untuk mulai cek outlet."}
        </div>
      ) : (
        <div className="space-y-3">
          {daftar.map((c) => (
            <KartuDaftarCek key={c.id} cek={c} />
          ))}
        </div>
      )}
    </div>
  );
}
