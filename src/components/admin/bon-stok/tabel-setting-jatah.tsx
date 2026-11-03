"use client";

import { useState } from "react";
import { toast } from "sonner";
import { simpanSettingJatah } from "@/app/admin/bon-stok/actions";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LABEL_KATEGORI, type BarisProdukBon, type KategoriProduk } from "@/lib/validasi/bon-stok";
import { SelAngkaOtomatis } from "./sel-angka-otomatis";

type Setting = Pick<BarisProdukBon, "is_flat" | "flat_total_gudang" | "flat_per_motoris">;

const KATEGORI: KategoriProduk[] = ["rokok", "gonusa"];

// Setting bawaan untuk Generate bon (keputusan No. 34). Bon yang sudah di-generate tidak ikut berubah.
export function TabelSettingJatah({ produk }: { produk: BarisProdukBon[] }) {
  const [setting, setSetting] = useState<Record<string, Setting>>(() =>
    Object.fromEntries(
      produk.map((p) => [p.id, { is_flat: p.is_flat, flat_total_gudang: p.flat_total_gudang, flat_per_motoris: p.flat_per_motoris }]),
    ),
  );
  const [ubahFlat, setUbahFlat] = useState<Set<string>>(new Set());

  function terapkan(id: string, ubahan: Partial<Setting>) {
    setSetting((s) => ({ ...s, [id]: { ...s[id], ...ubahan } }));
  }

  async function gantiFlat(p: BarisProdukBon, is_flat: boolean) {
    setUbahFlat((s) => new Set(s).add(p.id));
    const hasil = await simpanSettingJatah({ produk_id: p.id, kolom: "is_flat", nilai: is_flat }).catch(() => null);
    setUbahFlat((s) => {
      const baru = new Set(s);
      baru.delete(p.id);
      return baru;
    });
    if (!hasil?.ok) {
      toast.error(`${p.nama}: ${hasil?.pesan ?? "Tidak tersambung ke server."}`, { duration: 10000 });
      return;
    }
    // Mematikan Flat mengosongkan flat gudang di server dalam aksi yang sama.
    terapkan(p.id, is_flat ? { is_flat } : { is_flat, flat_total_gudang: null });
  }

  async function simpanAngka(id: string, kolom: "flat_total_gudang" | "flat_per_motoris", nilai: number | null) {
    const hasil = await simpanSettingJatah({ produk_id: id, kolom, nilai });
    if (hasil.ok) terapkan(id, { [kolom]: nilai });
    return hasil;
  }

  if (!produk.length) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">Belum ada produk aktif.</CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Angka bawaan untuk Generate bon; tersimpan otomatis per sel. Flat gudang = total keluar gudang per hari, jatah = bon awal per motoris. Mengubah setting tidak mengubah bon
        yang sudah di-generate; koreksi hari itu lewat tab Flat total.
      </p>
      <div data-grid-sel className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Brand</TableHead>
              <TableHead className="w-12 text-center">Flat</TableHead>
              <TableHead className="w-24 whitespace-normal">Flat gudang</TableHead>
              <TableHead className="w-24 whitespace-normal">Jatah awal per motoris</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {KATEGORI.map((kat) => {
              const daftar = produk.filter((p) => p.kategori === kat);
              if (!daftar.length) return null;
              return [
                <TableRow key={kat} className="bg-muted/50 hover:bg-muted/50">
                  <TableCell colSpan={4} className="font-semibold">
                    {LABEL_KATEGORI[kat]}
                  </TableCell>
                </TableRow>,
                ...daftar.map((p) => {
                  const s = setting[p.id];
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-normal">
                        <span className="font-medium">{p.nama}</span> <span className="text-xs text-muted-foreground">{p.satuan}</span>
                      </TableCell>
                      <TableCell>
                        <label className="flex min-h-9 items-center justify-center">
                          <Checkbox
                            checked={s.is_flat}
                            onCheckedChange={(c) => gantiFlat(p, c === true)}
                            aria-label={`Flat ${p.nama}`}
                            disabled={ubahFlat.has(p.id)}
                          />
                        </label>
                      </TableCell>
                      <TableCell>
                        {s.is_flat ? (
                          <SelAngkaOtomatis
                            nilai={s.flat_total_gudang}
                            simpan={(n) => simpanAngka(p.id, "flat_total_gudang", n)}
                            label={`Flat gudang ${p.nama}`}
                            kolom="flat"
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {s.is_flat ? (
                          <SelAngkaOtomatis
                            nilai={s.flat_per_motoris}
                            simpan={(n) => simpanAngka(p.id, "flat_per_motoris", n)}
                            label={`Jatah awal ${p.nama}`}
                            kolom="jatah"
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                }),
              ];
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
