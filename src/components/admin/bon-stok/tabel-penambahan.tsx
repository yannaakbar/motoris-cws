"use client";

import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { setPenambahan } from "@/app/admin/bon-stok/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat } from "@/lib/format";
import type { BarisBonAwal, BarisBonHarian, BarisMotorisBon, BarisProdukBon, BarisStok } from "@/lib/validasi/bon-stok";
import { PilihProdukTambahan } from "./pilih-produk-tambahan";
import { SelAngkaOtomatis } from "./sel-angka-otomatis";

type Motoris = BarisMotorisBon & { status: "aktif" | "nonaktif" };
type Produk = BarisProdukBon & { is_active: boolean };

type Props = {
  tanggal: string;
  libur: boolean;
  motoris: Motoris[];
  produk: Produk[];
  stok: BarisStok[];
  bonAwal: BarisBonAwal[];
  bonHarian: BarisBonHarian[];
};

const kunci = (karyawanId: string, produkId: string) => `${karyawanId}:${produkId}`;

/**
 * Tabel penambahan per tanggal (keputusan No. 34). Nilai yang diketik = total penambahan motoris × produk (absolut).
 * Daftar baris & kolom ditetapkan saat dimuat, agar baris yang dikosongkan tidak hilang selagi mengisi.
 */
export function TabelPenambahan({ tanggal, libur, motoris, produk, stok, bonAwal, bonHarian }: Props) {
  const [penambahan, setNilaiPenambahan] = useState<Map<string, number>>(
    () => new Map(stok.filter((s) => s.penambahan > 0).map((s) => [kunci(s.karyawan_id, s.produk_id), s.penambahan])),
  );
  const [produkTambahan, setProdukTambahan] = useState<string[]>([]);
  const [motorisTambahan, setMotorisTambahan] = useState<string[]>([]);

  const petaBonAwal = useMemo(() => new Map(stok.map((s) => [kunci(s.karyawan_id, s.produk_id), s.bon_awal])), [stok]);
  const adaBonAwal = useMemo(() => new Set(bonAwal.map((b) => kunci(b.karyawan_id, b.produk_id))), [bonAwal]);

  // Produk jatah hari itu = ada bon awal, atau flat total terisi (jatah 0 tanpa baris bon awal, keputusan No. 32).
  const produkJatah = useMemo(
    () => new Set([...bonAwal.map((b) => b.produk_id), ...bonHarian.filter((b) => b.flat_total != null).map((b) => b.produk_id)]),
    [bonAwal, bonHarian],
  );
  const baris = useMemo(() => {
    const ada = new Set([...produkJatah, ...stok.filter((s) => s.penambahan > 0).map((s) => s.produk_id), ...produkTambahan]);
    return produk.filter((p) => ada.has(p.id));
  }, [produk, produkJatah, stok, produkTambahan]);

  const pilihanProduk = useMemo(() => {
    const ada = new Set(baris.map((p) => p.id));
    return produk.filter((p) => p.is_active && !ada.has(p.id));
  }, [produk, baris]);

  // Kolom = motoris yang punya bon/penambahan hari itu + tambahan; belum ada sama sekali → semua motoris aktif.
  const kolom = useMemo(() => {
    const ada = new Set([...stok.filter((s) => s.bon_awal > 0 || s.penambahan > 0 || adaBonAwal.has(kunci(s.karyawan_id, s.produk_id))).map((s) => s.karyawan_id), ...motorisTambahan]);
    const daftar = motoris.filter((m) => ada.has(m.id));
    return daftar.length ? daftar : motoris.filter((m) => m.status === "aktif");
  }, [motoris, stok, adaBonAwal, motorisTambahan]);

  const pilihanMotoris = useMemo(() => {
    const ada = new Set(kolom.map((m) => m.id));
    return motoris.filter((m) => m.status === "aktif" && !ada.has(m.id));
  }, [motoris, kolom]);

  const [motorisHp, setMotorisHp] = useState<string | null>(null);
  const idHp = motorisHp ?? kolom[0]?.id ?? "";

  const nilaiBon = (m: string, p: string) => petaBonAwal.get(kunci(m, p)) ?? 0;
  const nilaiTambah = (m: string, p: string) => penambahan.get(kunci(m, p)) ?? 0;
  const totalProduk = (p: string) => motoris.reduce((n, m) => n + nilaiBon(m.id, p) + nilaiTambah(m.id, p), 0);
  const totalMotoris = (m: string) => baris.reduce((n, p) => n + nilaiBon(m, p.id) + nilaiTambah(m, p.id), 0);

  async function simpan(m: Motoris, p: Produk, nilai: number | null) {
    const hasil = await setPenambahan({ tanggal, karyawan_id: m.id, produk_id: p.id, qty: nilai ?? 0 });
    if (hasil.ok) setNilaiPenambahan((s) => new Map(s).set(kunci(m.id, p.id), hasil.penambahan));
    return hasil;
  }

  function pilihMotorisHp(id: string) {
    setMotorisHp(id);
    if (!kolom.some((m) => m.id === id)) setMotorisTambahan((s) => [...s, id]);
  }

  // Motoris/produk nonaktif tetap terlihat; koreksinya lewat tab Per karyawan.
  const terkunci = (m: Motoris, p: Produk) => libur || m.status !== "aktif" || !p.is_active;

  const namaProduk = (p: Produk) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-medium">{p.nama}</span>
      {!produkJatah.has(p.id) && (
        <Badge variant="outline" className="text-[10px]">
          di luar jatah
        </Badge>
      )}
    </div>
  );

  const dipilih = motoris.find((m) => m.id === idHp) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-60 flex-1 text-sm text-muted-foreground">
          Angka yang diketik = total penambahan motoris itu untuk produk itu pada tanggal ini (bukan ditambahkan); kosong atau 0 = tanpa penambahan. Tersimpan otomatis.
        </p>
        <PilihProdukTambahan produk={pilihanProduk} onPilih={(id) => setProdukTambahan((s) => [...s, id])} disabled={libur} />
        <div className="hidden md:block">
          <PilihMotorisTambahan motoris={pilihanMotoris} onPilih={(id) => setMotorisTambahan((s) => [...s, id])} disabled={libur} />
        </div>
      </div>

      {!baris.length ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Belum ada jatah atau penambahan pada tanggal ini. Generate bon di tab Bon awal, atau tambahkan produk.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop: baris = produk, kolom = motoris. */}
          <div data-grid-sel className="hidden overflow-x-auto rounded-md border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 min-w-40 bg-background">Produk</TableHead>
                  {kolom.map((m) => (
                    <TableHead key={m.id} className="min-w-24 whitespace-normal">
                      {m.nama}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Total ke motoris</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {baris.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="sticky left-0 z-10 bg-background">{namaProduk(p)}</TableCell>
                    {kolom.map((m) => (
                      <TableCell key={m.id} className="py-1 align-top">
                        <div className="text-[11px] leading-4 text-muted-foreground tabular-nums">
                          Bon {adaBonAwal.has(kunci(m.id, p.id)) ? formatBulat(nilaiBon(m.id, p.id)) : "—"}
                        </div>
                        <SelAngkaOtomatis
                          nilai={nilaiTambah(m.id, p.id)}
                          simpan={(n) => simpan(m, p, n)}
                          label={`Penambahan ${p.nama} ${m.nama}`}
                          kolom={m.id}
                          kosongNol
                          disabled={terkunci(m, p)}
                        />
                      </TableCell>
                    ))}
                    <TableCell className="text-right font-medium tabular-nums">{formatBulat(totalProduk(p.id))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="sticky left-0 z-10 bg-muted font-semibold">Total per motoris</TableCell>
                  {kolom.map((m) => (
                    <TableCell key={m.id} className="font-semibold tabular-nums">
                      {formatBulat(totalMotoris(m.id))}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-semibold tabular-nums">{formatBulat(baris.reduce((n, p) => n + totalProduk(p.id), 0))}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>

          {/* HP: per motoris. */}
          <div className="space-y-2 md:hidden">
            <Select value={idHp} onValueChange={pilihMotorisHp}>
              <SelectTrigger className="h-11 w-full" aria-label="Pilih motoris">
                <SelectValue placeholder="Pilih motoris" />
              </SelectTrigger>
              <SelectContent>
                {[...kolom, ...pilihanMotoris].map((m) => (
                  <SelectItem key={m.id} value={m.id} className="min-h-11">
                    {m.nama}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {dipilih && (
              <div data-grid-sel className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Produk</TableHead>
                      <TableHead className="text-right">Bon awal</TableHead>
                      <TableHead>Penambahan</TableHead>
                      <TableHead className="whitespace-normal text-right">Total ke motoris</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {baris.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="whitespace-normal">{namaProduk(p)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {adaBonAwal.has(kunci(dipilih.id, p.id)) ? formatBulat(nilaiBon(dipilih.id, p.id)) : "—"}
                        </TableCell>
                        <TableCell className="py-1">
                          <SelAngkaOtomatis
                            key={dipilih.id}
                            nilai={nilaiTambah(dipilih.id, p.id)}
                            simpan={(n) => simpan(dipilih, p, n)}
                            label={`Penambahan ${p.nama} ${dipilih.nama}`}
                            kolom="penambahan"
                            kosongNol
                            disabled={terkunci(dipilih, p)}
                          />
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatBulat(nilaiBon(dipilih.id, p.id) + nilaiTambah(dipilih.id, p.id))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={3} className="font-semibold">
                        Total
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{formatBulat(totalMotoris(dipilih.id))}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function PilihMotorisTambahan({ motoris, onPilih, disabled }: { motoris: Motoris[]; onPilih: (id: string) => void; disabled?: boolean }) {
  const [buka, setBuka] = useState(false);
  return (
    <Popover open={buka} onOpenChange={setBuka}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-9" disabled={disabled || !motoris.length}>
          <UserPlus /> Tambah motoris
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Cari motoris…" />
          <CommandList>
            <CommandEmpty>Motoris tidak ditemukan.</CommandEmpty>
            {motoris.map((m) => (
              <CommandItem
                key={m.id}
                value={`${m.nama} ${m.id_karyawan ?? ""}`}
                onSelect={() => {
                  onPilih(m.id);
                  setBuka(false);
                }}
                className="min-h-9"
              >
                {m.nama}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
