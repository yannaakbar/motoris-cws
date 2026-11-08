import type { Metadata } from "next";
import Link from "next/link";
import { FilterAudit } from "@/components/admin/sesi-audit/filter-audit";
import { TabSesi } from "@/components/admin/sesi-audit/tab-sesi";
import { TabelAudit } from "@/components/admin/sesi-audit/tabel-audit";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import {
  PER_HALAMAN_AUDIT,
  skemaFilterAudit,
  type BarisSesi,
  type FilterAudit as Filter,
  type HalamanAudit,
} from "@/lib/validasi/sesi-audit";
import { cn } from "cn";

export const metadata: Metadata = { title: "Sesi & Audit" };

const PATH = "/admin/sesi-audit";
const TAB = [
  { id: "sesi", label: "Sesi aktif" },
  { id: "audit", label: "Audit log" },
] as const;
type IdTab = (typeof TAB)[number]["id"];

type Supabase = Awaited<ReturnType<typeof createClient>>;

function GagalMuat({ apa }: { apa: string }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{apa} gagal dimuat. Muat ulang halaman.</AlertDescription>
    </Alert>
  );
}

function urlAudit(f: Filter, hal?: number) {
  const q = new URLSearchParams({ tab: "audit" });
  if (f.tabel) q.set("tabel", f.tabel);
  if (f.oleh) q.set("oleh", f.oleh);
  if (f.dari) q.set("dari", f.dari);
  if (f.sampai) q.set("sampai", f.sampai);
  if (f.cari) q.set("cari", f.cari);
  if (hal && hal > 1) q.set("hal", String(hal));
  return `${PATH}?${q.toString()}`;
}

async function BagianSesi({ supabase }: { supabase: Supabase }) {
  const { data, error } = await supabase.rpc("daftar_sesi_aktif");
  if (error || !data) {
    if (error) console.error("[sesi-audit] daftar_sesi_aktif gagal", { code: error.code, message: error.message });
    return <GagalMuat apa="Daftar sesi" />;
  }
  return <TabSesi sesi={data as BarisSesi[]} dimuatPada={new Date().toISOString()} />;
}

async function BagianAudit({ supabase, filter }: { supabase: Supabase; filter: Filter }) {
  const hal = filter.hal ?? 1;
  const { data, error } = await supabase.rpc("daftar_audit", {
    p_tabel: filter.tabel ?? null,
    p_oleh: filter.oleh ?? null,
    p_dari: filter.dari ?? null,
    p_sampai: filter.sampai ?? null,
    p_cari: filter.cari || null,
    p_hal: hal,
    p_per_hal: PER_HALAMAN_AUDIT,
  });
  if (error || !data) {
    if (error) console.error("[sesi-audit] daftar_audit gagal", { code: error.code, message: error.message });
    return <GagalMuat apa="Audit log" />;
  }
  const halaman = data as HalamanAudit;
  const jumlahHal = Math.max(1, Math.ceil(halaman.total / PER_HALAMAN_AUDIT));
  return (
    <div className="space-y-3">
      <FilterAudit pengubah={halaman.pengubah} />
      <TabelAudit
        data={halaman}
        hal={hal}
        perHal={PER_HALAMAN_AUDIT}
        urlSebelum={hal > 1 ? urlAudit(filter, Math.min(hal - 1, jumlahHal)) : null}
        urlBerikut={hal < jumlahHal ? urlAudit(filter, hal + 1) : null}
      />
    </div>
  );
}

export default async function HalamanSesiAudit({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await wajibPeran("admin");
  const mentah = await searchParams;
  const param = Object.fromEntries(Object.entries(mentah).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab: IdTab = param.tab === "audit" ? "audit" : "sesi";
  const filter = skemaFilterAudit.parse(param);
  const supabase = await createClient();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Sesi &amp; Audit</h1>
        <p className="text-sm text-muted-foreground">
          Siapa yang sedang login, paksa logout, dan riwayat perubahan data bernilai uang.
        </p>
      </div>

      <nav className="flex gap-1 border-b" aria-label="Tampilan sesi & audit">
        {TAB.map((t) => (
          <Link
            key={t.id}
            href={t.id === "sesi" ? PATH : `${PATH}?tab=audit`}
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

      {tab === "sesi" ? <BagianSesi supabase={supabase} /> : <BagianAudit supabase={supabase} filter={filter} />}
    </div>
  );
}
