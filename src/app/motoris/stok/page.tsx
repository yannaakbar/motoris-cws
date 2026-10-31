import type { Metadata } from "next";
import { CalendarDays, PackageX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { formatBulat, formatTanggal, hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import {
  KOLOM_PRODUK_BON,
  KOLOM_STOK,
  LABEL_KATEGORI,
  urutkanProduk,
  type BarisProdukBon,
  type BarisStok,
  type KategoriProduk,
} from "@/lib/validasi/bon-stok";

export const metadata: Metadata = { title: "Stok" };

export default async function HalamanStok() {
  await wajibPeran("motoris");
  const tanggal = hariIniJakarta();
  const supabase = await createClient();

  // RLS: motoris hanya melihat stok miliknya.
  const { data: stok, error } = await supabase.from("v_stok_harian").select(KOLOM_STOK).eq("tanggal", tanggal).returns<BarisStok[]>();
  const idProduk = (stok ?? []).map((s) => s.produk_id);
  const { data: produk, error: galatProduk } = idProduk.length
    ? await supabase.from("produk").select(KOLOM_PRODUK_BON).in("id", idProduk).returns<BarisProdukBon[]>()
    : { data: [] as BarisProdukBon[], error: null };

  const judul = (
    <div>
      <h1 className="text-lg font-semibold">Stok hari ini</h1>
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <CalendarDays className="size-4" />
        {formatTanggal(tanggal)}
      </p>
    </div>
  );

  if (error || galatProduk) {
    return (
      <div className="space-y-3">
        {judul}
        <Alert variant="destructive">
          <AlertDescription>Stok gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!stok?.length) {
    return (
      <div className="space-y-3">
        {judul}
        <Alert className="border-warning">
          <PackageX className="text-warning" />
          <AlertTitle>Belum ada bon hari ini, hubungi admin</AlertTitle>
          <AlertDescription>Rekap penjualan baru bisa diisi setelah admin membuatkan bon stok untukmu.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const petaStok = new Map(stok.map((s) => [s.produk_id, s]));
  const daftar = urutkanProduk(produk ?? []).map((p) => ({ produk: p, stok: petaStok.get(p.id)! }));
  const kategori: KategoriProduk[] = ["rokok", "gonusa"];

  return (
    <div className="space-y-4">
      {judul}
      {kategori.map((kat) => {
        const bagian = daftar.filter((d) => d.produk.kategori === kat);
        if (!bagian.length) return null;
        return (
          <section key={kat} className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase">{LABEL_KATEGORI[kat]}</h2>
            <ul className="space-y-2">
              {bagian.map(({ produk: p, stok: s }) => (
                <li key={p.id} className="rounded-lg border bg-background p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.nama}</p>
                      <p className="text-xs text-muted-foreground">{p.satuan}</p>
                    </div>
                    <div className="text-right">
                      <p className={cn("text-2xl leading-none font-semibold tabular-nums", s.sisa <= 0 && "text-destructive")}>
                        {formatBulat(s.sisa)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">sisa</p>
                    </div>
                  </div>
                  <dl className="mt-2 grid grid-cols-4 gap-1 border-t pt-2 text-center text-xs">
                    {[
                      ["Bon awal", s.bon_awal],
                      ["Tambah", s.penambahan],
                      ["Terjual", s.terjual],
                      ["N+", s.nplus],
                    ].map(([label, nilai]) => (
                      <div key={label}>
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="text-sm font-medium tabular-nums">{formatBulat(Number(nilai))}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-xs text-muted-foreground">Sisa = bon awal + tambah − terjual − N+. Sisa hari ini tidak terbawa ke besok.</p>
    </div>
  );
}
