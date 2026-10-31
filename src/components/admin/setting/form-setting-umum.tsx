"use client";

import { useState, useTransition } from "react";
import { Info, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { simpanSettingUmum } from "@/app/admin/setting/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaSettingUmum, TANPA_NPLUS, type InputSettingUmum, type ProdukNplus, type SettingUmum } from "@/lib/validasi/setting";

type Props = { nilai: SettingUmum; produk: ProdukNplus[]; nplusNonaktif: ProdukNplus | null };

const KATEGORI = [
  { id: "rokok", label: "Rokok" },
  { id: "gonusa", label: "Gonusa" },
] as const;

export function FormSettingUmum({ nilai, produk, nplusNonaktif }: Props) {
  const [isian, setIsian] = useState<InputSettingUmum>({
    nama_pgl: nilai.nama_pgl ?? "",
    produk_nplus_id: nilai.produk_nplus_id ?? TANPA_NPLUS,
    nama_pimpinan: nilai.nama_pimpinan ?? "",
    jabatan_pimpinan: nilai.jabatan_pimpinan ?? "",
  });
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function ubah<K extends keyof InputSettingUmum>(kunci: K, v: InputSettingUmum[K]) {
    setIsian((s) => ({ ...s, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaSettingUmum.safeParse(isian);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = await simpanSettingUmum(isian);
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
    });
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Setting umum</CardTitle>
        <CardDescription>Dipakai di cetak setoran, form rekap (N+), dan tanda tangan slip.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={kirim} noValidate className="space-y-4">
          {pesan && (
            <Alert variant="destructive" aria-live="polite">
              <AlertDescription>{pesan}</AlertDescription>
            </Alert>
          )}

          <Field id="nama_pgl" label="Nama PGL" galat={galat.nama_pgl} bantuan="Ditulis di cetak setoran.">
            <Input
              id="nama_pgl"
              value={isian.nama_pgl}
              onChange={(e) => ubah("nama_pgl", e.target.value)}
              maxLength={100}
              className="h-10"
              disabled={sedangProses}
            />
          </Field>

          <Field id="produk_nplus_id" label="Produk N+" galat={galat.produk_nplus_id}>
            <Select value={isian.produk_nplus_id} onValueChange={(v) => ubah("produk_nplus_id", v)} disabled={sedangProses}>
              <SelectTrigger id="produk_nplus_id" className="h-10! w-full" aria-invalid={galat.produk_nplus_id ? true : undefined}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TANPA_NPLUS}>Tidak ada N+</SelectItem>
                {nplusNonaktif && (
                  <SelectItem value={nplusNonaktif.id} disabled>
                    {nplusNonaktif.nama} ({nplusNonaktif.kode}) — nonaktif
                  </SelectItem>
                )}
                {KATEGORI.map((kat) => {
                  const daftar = produk.filter((p) => p.kategori === kat.id);
                  if (!daftar.length) return null;
                  return (
                    <SelectGroup key={kat.id}>
                      <SelectSeparator />
                      <SelectLabel>{kat.label}</SelectLabel>
                      {daftar.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nama} ({p.kode})
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  );
                })}
              </SelectContent>
            </Select>
          </Field>
          <p className="flex gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              N+ = barang bonus: stok keluar tetapi tidak dihitung penjualan. &quot;Tidak ada N+&quot; menyembunyikan isian N+ di form rekap. Produk N+
              disalin ke rekap saat disimpan, jadi mengganti produk N+ tidak mengubah rekap lama (keputusan No. 9).
            </span>
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="nama_pimpinan" label="Nama pimpinan" galat={galat.nama_pimpinan} bantuan="Tanda tangan slip gaji.">
              <Input
                id="nama_pimpinan"
                value={isian.nama_pimpinan}
                onChange={(e) => ubah("nama_pimpinan", e.target.value)}
                maxLength={100}
                className="h-10"
                disabled={sedangProses}
              />
            </Field>
            <Field id="jabatan_pimpinan" label="Jabatan pimpinan" galat={galat.jabatan_pimpinan}>
              <Input
                id="jabatan_pimpinan"
                value={isian.jabatan_pimpinan}
                onChange={(e) => ubah("jabatan_pimpinan", e.target.value)}
                maxLength={100}
                className="h-10"
                disabled={sedangProses}
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={sedangProses} className="h-10">
              {sedangProses && <Loader2 className="animate-spin" />}
              Simpan setting umum
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
