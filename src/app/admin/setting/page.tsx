import type { Metadata } from "next";
import Link from "next/link";
import { FormSettingUmum } from "@/components/admin/setting/form-setting-umum";
import { TabAsetSlip, type AsetSlip } from "@/components/admin/setting/tab-aset-slip";
import { TabAturanInsentif } from "@/components/admin/setting/tab-aturan-insentif";
import { TabParameterGaji } from "@/components/admin/setting/tab-parameter-gaji";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { hariIniJakarta } from "@/lib/format";
import { BUCKET_ASET } from "@/lib/slip/konstanta";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import {
  KOLOM_PARAMETER_GAJI,
  type BarisAturan,
  type BarisParameterGaji,
  type PeriodeAturan,
  type ProdukNplus,
  type SettingUmum,
} from "@/lib/validasi/setting";
import { JENIS_ASET, KOLOM_ASET } from "@/lib/validasi/slip";

export const metadata: Metadata = { title: "Setting" };

const TAB = [
  { id: "gaji", label: "Parameter gaji" },
  { id: "insentif", label: "Aturan insentif" },
  { id: "umum", label: "Umum" },
  { id: "aset", label: "Aset slip" },
] as const;
type IdTab = (typeof TAB)[number]["id"];

function GagalMuat() {
  return (
    <Alert variant="destructive">
      <AlertDescription>Data setting gagal dimuat. Muat ulang halaman.</AlertDescription>
    </Alert>
  );
}

async function IsiTab({ tab }: { tab: IdTab }) {
  const supabase = await createClient();

  if (tab === "gaji") {
    const { data, error } = await supabase
      .from("v_parameter_gaji")
      .select(KOLOM_PARAMETER_GAJI)
      .order("berlaku_mulai", { ascending: false })
      .returns<BarisParameterGaji[]>();
    if (error) return <GagalMuat />;
    return <TabParameterGaji data={data} hariIni={hariIniJakarta()} />;
  }

  if (tab === "insentif") {
    const [aturan, periode] = await Promise.all([
      supabase.from("aturan_insentif").select("periode_id, kpi, nominal, is_penentu").returns<BarisAturan[]>(),
      supabase
        .from("periode_kpi")
        .select("id, bulan, tahun, status")
        .order("tahun", { ascending: false })
        .order("bulan", { ascending: false })
        .returns<PeriodeAturan[]>(),
    ]);
    if (aturan.error || periode.error) return <GagalMuat />;
    return <TabAturanInsentif aturan={aturan.data} periode={periode.data} />;
  }

  if (tab === "aset") {
    const { data, error } = await supabase
      .from("setting_umum")
      .select("gambar_header_path, gambar_footer_path, gambar_ttd_path")
      .eq("id", 1)
      .maybeSingle<Record<(typeof KOLOM_ASET)[keyof typeof KOLOM_ASET], string | null>>();
    if (error) return <GagalMuat />;
    // Pratinjau lewat signed URL berumur pendek (bucket private, khusus admin).
    const aset = await Promise.all(
      JENIS_ASET.map(async (jenis): Promise<AsetSlip> => {
        const path = data?.[KOLOM_ASET[jenis]] ?? null;
        if (!path) return { jenis, path: null, url: null };
        const { data: url } = await supabase.storage.from(BUCKET_ASET).createSignedUrl(path, 600);
        return { jenis, path, url: url?.signedUrl ?? null };
      }),
    );
    return <TabAsetSlip aset={aset} />;
  }

  const [setting, produk] = await Promise.all([
    supabase.from("setting_umum").select("nama_pgl, produk_nplus_id, nama_pimpinan, jabatan_pimpinan").eq("id", 1).maybeSingle<SettingUmum>(),
    supabase
      .from("produk")
      .select("id, kode, nama, kategori")
      .eq("is_active", true)
      .order("kategori")
      .order("urutan")
      .order("nama")
      .returns<ProdukNplus[]>(),
  ]);
  if (setting.error || produk.error) return <GagalMuat />;
  const nilai: SettingUmum = setting.data ?? { nama_pgl: null, produk_nplus_id: null, nama_pimpinan: null, jabatan_pimpinan: null };
  // Produk N+ yang kini nonaktif tetap ditampilkan agar admin tahu apa yang sedang terpasang.
  let nplusNonaktif: ProdukNplus | null = null;
  if (nilai.produk_nplus_id && !produk.data.some((p) => p.id === nilai.produk_nplus_id)) {
    const { data } = await supabase.from("produk").select("id, kode, nama, kategori").eq("id", nilai.produk_nplus_id).maybeSingle<ProdukNplus>();
    nplusNonaktif = data;
  }
  return <FormSettingUmum key={JSON.stringify(nilai)} nilai={nilai} produk={produk.data} nplusNonaktif={nplusNonaktif} />;
}

export default async function HalamanSetting({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  await wajibPeran("admin");
  const param = await searchParams;
  const tab: IdTab = TAB.some((t) => t.id === param.tab) ? (param.tab as IdTab) : "gaji";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Setting</h1>
        <p className="text-sm text-muted-foreground">Parameter gaji, aturan insentif, setting umum, dan gambar slip. Semua perubahan tercatat di audit log.</p>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Bagian setting">
        {TAB.map((t) => (
          <Link
            key={t.id}
            href={`/admin/setting?tab=${t.id}`}
            scroll={false}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-10 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
              tab === t.id ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <IsiTab tab={tab} />
    </div>
  );
}
