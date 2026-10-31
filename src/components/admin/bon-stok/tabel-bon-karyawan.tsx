"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Loader2, Save, Search, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { hapusPenambahan, simpanBonKaryawan } from "@/app/admin/bon-stok/actions";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBulat } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  LABEL_KATEGORI,
  periksaQty,
  saringQty,
  teksKeQty,
  type BarisBonAwal,
  type BarisMotorisBon,
  type BarisPenambahan,
  type BarisProdukBon,
  type BarisStok,
} from "@/lib/validasi/bon-stok";
import { PilihProdukTambahan } from "./pilih-produk-tambahan";

type Props = {
  tanggal: string;
  libur: boolean;
  karyawanDipilih: string | null;
  motoris: BarisMotorisBon[];
  produk: (BarisProdukBon & { is_active: boolean })[];
  stok: BarisStok[];
  bonAwal: BarisBonAwal[];
  penambahan: BarisPenambahan[];
};

const formatJam = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const STOK_KOSONG = { bon_awal: 0, penambahan: 0, terjual: 0, nplus: 0, koreksi: 0, sisa: 0 };

export function TabelBonKaryawan({ tanggal, libur, karyawanDipilih, motoris, produk, stok, bonAwal, penambahan }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [cari, setCari] = useState("");
  const [sedangProses, mulai] = useTransition();
  const [riwayatBuka, setRiwayatBuka] = useState<Set<string>>(new Set());
  const [hapus, setHapus] = useState<{ baris: BarisPenambahan; nama: string } | null>(null);
  // Produk yang ditambahkan lewat "Tambah produk lain" (belum tersimpan).
  const [produkTambahan, setProdukTambahan] = useState<string[]>([]);

  const punyaBon = useMemo(() => new Set(bonAwal.map((b) => b.karyawan_id)), [bonAwal]);
  const karyawan = motoris.find((m) => m.id === karyawanDipilih) ?? null;

  // Produk dengan baris bon awal (hasil generate) untuk karyawan ini; selain itu = di luar bon awal.
  const adaBonAwal = useMemo(
    () => new Set(karyawan ? bonAwal.filter((b) => b.karyawan_id === karyawan.id).map((b) => b.produk_id) : []),
    [karyawan, bonAwal],
  );

  // Baris = produk yang punya stok karyawan ini + produk tambahan (urutan produk: rokok lalu Gonusa).
  const stokKaryawan = useMemo(() => {
    if (!karyawan) return [];
    const peta = new Map(stok.filter((s) => s.karyawan_id === karyawan.id).map((s) => [s.produk_id, s]));
    const tambahan = new Set(produkTambahan);
    return produk
      .filter((p) => peta.has(p.id) || tambahan.has(p.id))
      .map((p) => ({
        produk: p,
        stok: peta.get(p.id) ?? { ...STOK_KOSONG, karyawan_id: karyawan.id, produk_id: p.id },
        baru: !peta.has(p.id),
      }));
  }, [karyawan, stok, produk, produkTambahan]);

  const pilihanTambahan = useMemo(() => {
    const ada = new Set(stokKaryawan.map((b) => b.produk.id));
    return produk.filter((p) => p.is_active && !ada.has(p.id));
  }, [produk, stokKaryawan]);

  const [isianBon, setIsianBon] = useState<Record<string, string>>(() =>
    Object.fromEntries(stokKaryawan.map((b) => [b.produk.id, String(b.stok.bon_awal)])),
  );
  const [tambah, setTambah] = useState<Record<string, string>>({});

  const baris = stokKaryawan.map(({ produk: p, stok: s, baru }) => {
    const luarBon = !adaBonAwal.has(p.id);
    // Di luar bon awal: bon awal tetap 0, stok hanya lewat penambahan (keputusan No. 20).
    const teksBon = luarBon ? "0" : (isianBon[p.id] ?? String(s.bon_awal));
    const bonBaru = teksKeQty(teksBon);
    const tambahBaru = teksKeQty(tambah[p.id] ?? "") ?? 0;
    let galat = bonBaru === null ? "Bon awal wajib diisi" : periksaQty(bonBaru) ?? periksaQty(tambahBaru);
    const bon = bonBaru ?? s.bon_awal;
    const total = bon + s.penambahan + tambahBaru;
    const sisa = s.sisa - s.bon_awal + bon + tambahBaru;
    if (!galat && sisa < 0) galat = luarBon ? `Sisa jadi ${sisa}. Stok kurang ${-sisa}.` : `Sisa jadi ${sisa}. Bon awal minimal ${bon - sisa}.`;
    const bonBerubah = !luarBon && bonBaru !== null && bonBaru !== s.bon_awal;
    return {
      produk: p,
      stok: s,
      baru,
      luarBon,
      teksBon,
      galat,
      total,
      sisa,
      bonBerubah,
      tambahBaru,
      riwayat: penambahan.filter((r) => r.karyawan_id === s.karyawan_id && r.produk_id === p.id),
    };
  });
  const diubah = baris.filter((b) => b.bonBerubah || b.tambahBaru > 0);
  const adaGalat = baris.some((b) => b.galat);

  const tampilMotoris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return q ? motoris.filter((m) => [m.nama, m.id_karyawan ?? ""].some((t) => t.toLowerCase().includes(q))) : motoris;
  }, [motoris, cari]);

  function pilihKaryawan(id: string) {
    if (id === karyawanDipilih) return;
    if (diubah.length && !window.confirm("Perubahan yang belum disimpan akan hilang. Lanjut pilih karyawan lain?")) return;
    const q = new URLSearchParams({ tanggal, tab: "karyawan", karyawan: id });
    router.replace(`${pathname}?${q}`, { scroll: false });
  }

  function batalkan() {
    setIsianBon(Object.fromEntries(stokKaryawan.map((b) => [b.produk.id, String(b.stok.bon_awal)])));
    setTambah({});
    setProdukTambahan([]);
  }

  function tambahProduk(id: string) {
    setProdukTambahan((s) => [...s, id]);
  }

  function simpan() {
    if (!karyawan || !diubah.length) return;
    if (adaGalat) {
      toast.error("Ada isian yang tidak valid (ditandai merah). Perbaiki dulu sebelum menyimpan.");
      return;
    }
    mulai(async () => {
      const hasil = await simpanBonKaryawan({
        tanggal,
        karyawan_id: karyawan.id,
        items: diubah.map((b) => ({
          produk_id: b.produk.id,
          ...(b.bonBerubah ? { bon_awal: teksKeQty(b.teksBon) ?? 0 } : {}),
          ...(b.tambahBaru > 0 ? { penambahan: b.tambahBaru } : {}),
        })),
      });
      if (!hasil.ok) toast.error(hasil.pesan, { duration: 10000 });
      else toast.success(hasil.pesan);
    });
  }

  function jalankanHapus() {
    if (!hapus) return;
    mulai(async () => {
      const hasil = await hapusPenambahan({ id: hapus.baris.id });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      setHapus(null);
    });
  }

  function toggleRiwayat(id: string) {
    setRiwayatBuka((s) => {
      const baru = new Set(s);
      if (baru.has(id)) baru.delete(id);
      else baru.add(id);
      return baru;
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      {/* Daftar karyawan */}
      <Card className="self-start py-3">
        <CardContent className="space-y-2 px-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama atau ID…" className="h-9 pl-8" aria-label="Cari karyawan" />
          </div>
          <ul className="max-h-64 space-y-0.5 overflow-y-auto lg:max-h-[28rem]">
            {tampilMotoris.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => pilihKaryawan(m.id)}
                  aria-current={m.id === karyawanDipilih ? "true" : undefined}
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted",
                    m.id === karyawanDipilih && "bg-accent text-accent-foreground hover:bg-accent",
                  )}
                >
                  <span className="flex-1 truncate">{m.nama}</span>
                  {punyaBon.has(m.id) ? (
                    <span className="size-2 shrink-0 rounded-full bg-success" title="Sudah punya bon" />
                  ) : (
                    <span className="size-2 shrink-0 rounded-full bg-muted-foreground/40" title="Belum punya bon" />
                  )}
                </button>
              </li>
            ))}
            {!tampilMotoris.length && <li className="px-2 py-1 text-sm text-muted-foreground">Tidak ditemukan.</li>}
          </ul>
        </CardContent>
      </Card>

      {/* Tabel bon karyawan */}
      <div className="min-w-0 space-y-3">
        {!karyawan ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">Pilih karyawan untuk melihat dan mengubah bonnya.</CardContent>
          </Card>
        ) : !stokKaryawan.length ? (
          <Card>
            <CardContent className="space-y-3 py-8 text-center text-sm text-muted-foreground">
              <p>
                {karyawan.nama} belum punya bon pada tanggal ini. Buat bon awal lewat tab Bon awal, atau tambahkan produk di luar bon awal.
              </p>
              <PilihProdukTambahan produk={pilihanTambahan} onPilih={tambahProduk} disabled={libur} />
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex-1 text-base font-semibold">
                {karyawan.nama} <span className="text-sm font-normal text-muted-foreground">{karyawan.id_karyawan}</span>
              </h2>
              <PilihProdukTambahan produk={pilihanTambahan} onPilih={tambahProduk} disabled={libur || sedangProses} />
              {(diubah.length > 0 || produkTambahan.length > 0) && (
                <Button variant="outline" className="h-9" onClick={batalkan} disabled={sedangProses}>
                  <Undo2 /> Batalkan
                </Button>
              )}
              <Button className="h-9" onClick={simpan} disabled={libur || sedangProses || !diubah.length || adaGalat}>
                {sedangProses ? <Loader2 className="animate-spin" /> : <Save />}
                Simpan{diubah.length ? ` (${diubah.length})` : ""}
              </Button>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produk</TableHead>
                    <TableHead className="w-28">Bon awal</TableHead>
                    <TableHead className="text-right">Penambahan</TableHead>
                    <TableHead className="w-28">Tambah</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Terjual</TableHead>
                    <TableHead className="text-right">N+</TableHead>
                    <TableHead className="text-right">Sisa</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {baris.map((b) => {
                    const buka = riwayatBuka.has(b.produk.id);
                    return (
                      <Fragment key={b.produk.id}>
                        <TableRow data-state={b.bonBerubah || b.tambahBaru > 0 ? "selected" : undefined}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{b.produk.nama}</span>
                              {b.stok.bon_awal === 0 && (
                                <Badge variant="outline" className="text-[10px]">
                                  di luar bon awal
                                </Badge>
                              )}
                              {b.baru && (
                                <button
                                  type="button"
                                  onClick={() => setProdukTambahan((s) => s.filter((id) => id !== b.produk.id))}
                                  className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-label={`Batalkan tambah ${b.produk.nama}`}
                                >
                                  <X className="size-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {LABEL_KATEGORI[b.produk.kategori]} · {b.produk.satuan}
                            </div>
                            {b.galat && <div className="mt-1 text-xs text-destructive">{b.galat}</div>}
                          </TableCell>
                          <TableCell>
                            <Input
                              inputMode="numeric"
                              value={b.teksBon}
                              onChange={(e) => setIsianBon((s) => ({ ...s, [b.produk.id]: saringQty(e.target.value) }))}
                              aria-label={`Bon awal ${b.produk.nama}`}
                              aria-invalid={!!b.galat}
                              title={b.luarBon ? "Tidak ada bon awal; isi lewat Tambah" : undefined}
                              className="h-9 w-24 text-right tabular-nums"
                              disabled={libur || b.luarBon}
                            />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {b.riwayat.length ? (
                              <button
                                type="button"
                                onClick={() => toggleRiwayat(b.produk.id)}
                                className="inline-flex min-h-9 items-center gap-1 rounded-md px-1 hover:bg-muted"
                                aria-expanded={buka}
                                aria-label={`Riwayat penambahan ${b.produk.nama}`}
                              >
                                {buka ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                                {formatBulat(b.stok.penambahan)}
                                <Badge variant="secondary">{b.riwayat.length}×</Badge>
                              </button>
                            ) : (
                              formatBulat(b.stok.penambahan)
                            )}
                          </TableCell>
                          <TableCell>
                            <Input
                              inputMode="numeric"
                              value={tambah[b.produk.id] ?? ""}
                              onChange={(e) => setTambah((s) => ({ ...s, [b.produk.id]: saringQty(e.target.value) }))}
                              placeholder="0"
                              aria-label={`Tambah ${b.produk.nama}`}
                              className="h-9 w-24 text-right tabular-nums"
                              disabled={libur}
                            />
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{formatBulat(b.total)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatBulat(b.stok.terjual)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatBulat(b.stok.nplus)}</TableCell>
                          <TableCell className={cn("text-right font-semibold tabular-nums", b.sisa < 0 && "text-destructive")}>
                            {formatBulat(b.sisa)}
                          </TableCell>
                        </TableRow>
                        {buka &&
                          b.riwayat.map((r) => (
                            <TableRow key={r.id} className="bg-muted/40 hover:bg-muted/40">
                              <TableCell colSpan={2} className="pl-6 text-xs text-muted-foreground">
                                {formatJam.format(new Date(r.dibuat_pada))} · oleh {r.oleh ?? "—"}
                              </TableCell>
                              <TableCell className="text-right text-xs tabular-nums">+{formatBulat(r.qty)}</TableCell>
                              <TableCell colSpan={5}>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 text-destructive hover:text-destructive"
                                  onClick={() => setHapus({ baris: r, nama: b.produk.nama })}
                                  disabled={sedangProses}
                                >
                                  <Trash2 /> Hapus
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">
              Total = bon awal + penambahan tercatat + tambah baru. Setiap penambahan disimpan sebagai catatan baru beserta admin yang menginput.
              Produk di luar bon awal boleh ditambah lewat &quot;Tambah produk lain&quot; (bon awal 0). Perubahan ditolak bila membuat sisa kurang dari 0.
            </p>
          </>
        )}
      </div>

      <AlertDialog open={!!hapus} onOpenChange={(b) => !b && !sedangProses && setHapus(null)}>
        <AlertDialogContent>
          {hapus && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Hapus penambahan {hapus.nama} +{formatBulat(hapus.baris.qty)}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Dicatat pukul {formatJam.format(new Date(hapus.baris.dibuat_pada))} oleh {hapus.baris.oleh ?? "—"}. Penghapusan tercatat di audit log dan
                  ditolak bila membuat sisa kurang dari 0.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
                <Button variant="destructive" onClick={jalankanHapus} disabled={sedangProses}>
                  {sedangProses && <Loader2 className="animate-spin" />}
                  Hapus
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
