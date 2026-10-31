"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LABEL_KATEGORI, type BarisProdukBon, type KategoriProduk } from "@/lib/validasi/bon-stok";

type Props = { produk: BarisProdukBon[]; onPilih: (id: string) => void; disabled?: boolean };

/** Pilih produk aktif yang belum ada di tabel karyawan (penambahan di luar bon awal, keputusan No. 20). */
export function PilihProdukTambahan({ produk, onPilih, disabled }: Props) {
  const [buka, setBuka] = useState(false);
  const kategori: KategoriProduk[] = ["rokok", "gonusa"];

  return (
    <Popover open={buka} onOpenChange={setBuka}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-9" disabled={disabled || !produk.length}>
          <Plus /> Tambah produk lain
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command>
          <CommandInput placeholder="Cari produk…" />
          <CommandList>
            <CommandEmpty>Produk tidak ditemukan.</CommandEmpty>
            {kategori.map((kat) => {
              const daftar = produk.filter((p) => p.kategori === kat);
              if (!daftar.length) return null;
              return (
                <CommandGroup key={kat} heading={LABEL_KATEGORI[kat]}>
                  {daftar.map((p) => (
                    <CommandItem
                      key={p.id}
                      value={`${p.nama} ${p.kode}`}
                      onSelect={() => {
                        onPilih(p.id);
                        setBuka(false);
                      }}
                      className="min-h-9"
                    >
                      <span className="flex-1">{p.nama}</span>
                      <span className="text-xs text-muted-foreground">{p.satuan}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
