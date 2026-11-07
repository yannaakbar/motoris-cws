import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { FilterOutlet } from "@/components/admin/outlet/filter-outlet";
import { PetaOutletDinamis } from "@/components/admin/outlet/peta-dinamis";
import { TabelOutlet } from "@/components/admin/outlet/tabel-outlet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import {
  PER_HALAMAN_OUTLET,
  skemaFilterOutlet,
  type FilterOutlet as Filter,
  type HalamanOutlet,
  type InfoOutlet,
  type TitikOutlet,
} from "@/lib/validasi/outlet";
import { cn } from "cn";

export const metadata: Metadata = { title: "Outlet" };

const TAB = [
  { id: "daftar", label: "Daftar" },
  { id: "peta", label: "Peta" },
] as const;
type IdTab = (typeof TAB)[number]["id"];

type Supabase = Awaited<ReturnType<typeof createClient>>;

function GagalMuat() {
  return (
    <Alert variant="destructive">
      <AlertDescription>Data outlet gagal dimuat. Muat ulang halaman.</AlertDescription>
    </Alert>
  );
}

function argFilter(f: Filter) {
  return { p_zona: f.zona || null, p_sektor: f.sektor || null, p_status: f.status ?? null, p_cari: f.cari || null };
}

function urlDengan(tab: IdTab, f: Filter, hal?: number) {
  const q = new URLSearchParams();
  if (tab !== "daftar") q.set("tab", tab);
  if (f.zona) q.set("zona", f.zona);
  if (f.sektor) q.set("sektor", f.sektor);
  if (f.status) q.set("status", f.status);
  if (f.cari) q.set("cari", f.cari);
  if (hal && hal > 1) q.set("hal", String(hal));
  const s = q.toString();
  return s ? `/admin/outlet?${s}` : "/admin/outlet";
}

async function TabDaftar({ supabase, filter }: { supabase: Supabase; filter: Filter }) {
  const hal = filter.hal ?? 1;
  const { data, error } = await supabase.rpc("daftar_outlet", {
    ...argFilter(filter),
    p_hal: hal,
    p_per_hal: PER_HALAMAN_OUTLET,
  });
  if (error || !data) {
    if (error) console.error("[outlet] daftar_outlet gagal", { code: error.code, message: error.message });
    return <GagalMuat />;
  }
  return (
    <TabelOutlet
      data={data as HalamanOutlet}
      hal={hal}
      perHal={PER_HALAMAN_OUTLET}
      urlHal={(h) => urlDengan("daftar", filter, h)}
    />
  );
}

async function TabPeta({ supabase, filter }: { supabase: Supabase; filter: Filter }) {
  const { data, error } = await supabase.rpc("daftar_titik_outlet", argFilter(filter));
  if (error || !data) {
    if (error) console.error("[outlet] daftar_titik_outlet gagal", { code: error.code, message: error.message });
    return <GagalMuat />;
  }
  const titik = data as TitikOutlet[];
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {titik.length.toLocaleString("id-ID")} outlet bertitik GPS. Titik hitam = sudah ada foto, abu = belum ada foto.
      </p>
      <PetaOutletDinamis titik={titik} />
    </div>
  );
}

export default async function HalamanOutlet({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await wajibPeran("admin");
  const mentah = await searchParams;
  const param = Object.fromEntries(Object.entries(mentah).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab: IdTab = param.tab === "peta" ? "peta" : "daftar";
  const filter = skemaFilterOutlet.parse(param);

  const supabase = await createClient();
  const { data: infoData, error: infoGalat } = await supabase.rpc("info_outlet");
  if (infoGalat) console.error("[outlet] info_outlet gagal", { code: infoGalat.code, message: infoGalat.message });
  const info = infoData as InfoOutlet | null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Outlet</h1>
          <p className="text-sm text-muted-foreground">Data outlet, titik GPS, dan foto. Hapus = nonaktifkan.</p>
        </div>
        <Button asChild className="h-11 md:h-9">
          <Link href="/admin/outlet/baru">
            <Plus /> Tambah outlet
          </Link>
        </Button>
      </div>

      {info && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Total outlet", nilai: info.total },
            { label: "Aktif", nilai: info.aktif },
            { label: "Tanpa titik GPS", nilai: info.tanpa_koordinat },
            { label: "Tanpa foto", nilai: info.tanpa_foto },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">{k.label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{k.nilai.toLocaleString("id-ID")}</dd>
            </div>
          ))}
        </dl>
      )}

      <nav className="flex gap-1 border-b" aria-label="Tampilan outlet">
        {TAB.map((t) => (
          <Link
            key={t.id}
            href={urlDengan(t.id, { ...filter, hal: undefined })}
            scroll={false}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-4 text-sm font-medium transition-colors md:h-10",
              tab === t.id ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {info ? <FilterOutlet info={info} /> : <GagalMuat />}

      {tab === "daftar" ? <TabDaftar supabase={supabase} filter={filter} /> : <TabPeta supabase={supabase} filter={filter} />}
    </div>
  );
}
