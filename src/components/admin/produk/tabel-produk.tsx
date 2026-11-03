"use client";

import { useMemo, useState, useTransition } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type FilterFn,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleCheck,
  CircleOff,
  History,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { hapusProduk, ubahStatusProduk, type HasilAksiProduk } from "@/app/admin/_produk/actions";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRupiah } from "@/lib/format";
import type { BarisProduk, KategoriProduk } from "@/lib/validasi/produk";
import { DialogFormGonusa } from "./dialog-form-gonusa";
import { DialogFormRokok } from "./dialog-form-rokok";
import { DialogRiwayatHarga, DialogUbahHarga } from "./dialog-harga";

type Konfirmasi = { jenis: "nonaktif" | "aktif" | "hapus"; produk: BarisProduk };

const TEKS_KONFIRMASI: Record<Konfirmasi["jenis"], { judul: string; isi: string; tombol: string }> = {
  nonaktif: {
    judul: "Nonaktifkan produk?",
    isi: "Produk hilang dari form rekap dan bon. Rekap, stok, dan riwayat harga lama tetap utuh.",
    tombol: "Nonaktifkan",
  },
  aktif: {
    judul: "Aktifkan kembali?",
    isi: "Produk muncul lagi di form rekap dan bon dengan harga yang berlaku.",
    tombol: "Aktifkan",
  },
  hapus: {
    judul: "Hapus produk?",
    isi: "Bila belum pernah dipakai di rekap atau bon, produk dan riwayat harganya dihapus permanen. Bila sudah pernah dipakai, produk hanya dinonaktifkan agar data lama tetap utuh.",
    tombol: "Hapus",
  },
};

const cariProduk: FilterFn<BarisProduk> = (row, _kolom, nilai: string) => {
  const q = nilai.trim().toLowerCase();
  if (!q) return true;
  const p = row.original;
  return [p.nama, p.kode, p.nama_cetak, p.sub_kategori].some((t) => t?.toLowerCase().includes(q));
};

function BadgeStatus({ aktif }: { aktif: boolean }) {
  return aktif ? (
    <Badge className="bg-success text-success-foreground">Aktif</Badge>
  ) : (
    <Badge variant="secondary" className="text-muted-foreground">
      Nonaktif
    </Badge>
  );
}

function JudulUrut({ judul, arah, onKlik }: { judul: string; arah: false | "asc" | "desc"; onKlik: () => void }) {
  return (
    <button type="button" onClick={onKlik} className="-ml-1 inline-flex items-center gap-1 rounded px-1 hover:bg-muted">
      {judul}
      {arah === "asc" && <ArrowUp className="size-3.5" />}
      {arah === "desc" && <ArrowDown className="size-3.5" />}
    </button>
  );
}

const kosong = <span className="text-muted-foreground">—</span>;

function kolomKategori(kategori: KategoriProduk): ColumnDef<BarisProduk>[] {
  const urutan: ColumnDef<BarisProduk> = {
    accessorKey: "urutan",
    header: ({ column }) => <JudulUrut judul="No" arah={column.getIsSorted()} onKlik={() => column.toggleSorting()} />,
    cell: ({ getValue }) => <span className="tabular-nums">{getValue<number>()}</span>,
  };
  const kode: ColumnDef<BarisProduk> = {
    accessorKey: "kode",
    header: ({ column }) => <JudulUrut judul="Kode" arah={column.getIsSorted()} onKlik={() => column.toggleSorting()} />,
    cell: ({ getValue }) => <span className="font-mono text-xs">{getValue<string>()}</span>,
  };
  const nama: ColumnDef<BarisProduk> = {
    accessorKey: "nama",
    header: ({ column }) => <JudulUrut judul="Nama" arah={column.getIsSorted()} onKlik={() => column.toggleSorting()} />,
    cell: ({ getValue }) => <span className="font-medium">{getValue<string>()}</span>,
  };
  const harga: ColumnDef<BarisProduk> = {
    accessorKey: "harga_berlaku",
    header: ({ column }) => <JudulUrut judul="Harga berlaku" arah={column.getIsSorted()} onKlik={() => column.toggleSorting()} />,
    cell: ({ row }) =>
      row.original.harga_berlaku == null ? (
        <Badge variant="destructive">Belum ada harga</Badge>
      ) : (
        <span className="whitespace-nowrap tabular-nums">{formatRupiah(row.original.harga_berlaku)}</span>
      ),
  };
  const status: ColumnDef<BarisProduk> = {
    id: "status",
    accessorFn: (p) => (p.is_active ? "aktif" : "nonaktif"),
    header: "Status",
    filterFn: "equalsString",
    cell: ({ row }) => <BadgeStatus aktif={row.original.is_active} />,
  };

  if (kategori === "rokok") {
    return [
      urutan,
      kode,
      nama,
      { accessorKey: "nama_cetak", header: "Nama cetak", cell: ({ getValue }) => getValue<string | null>() ?? kosong },
      harga,
      {
        accessorKey: "isi_per_bal",
        header: "Isi/bal",
        cell: ({ getValue }) => {
          const isi = getValue<number | null>();
          return isi ? <span className="whitespace-nowrap">{isi} bks</span> : kosong;
        },
      },
      {
        id: "flat",
        header: "Flat",
        cell: ({ row }) => {
          const p = row.original;
          if (!p.is_flat) return <span className="text-muted-foreground">Tidak</span>;
          // Seed flat_per_motoris NULL (keputusan No. 2): tandai agar admin mengisinya.
          return p.flat_per_motoris == null ? (
            <Badge className="bg-warning text-warning-foreground">Ya · jumlah belum diisi</Badge>
          ) : (
            <span className="whitespace-nowrap">
              Ya · {p.flat_per_motoris} bks/motoris
              {p.flat_total_gudang != null ? (
                ` · total ${p.flat_total_gudang}`
              ) : (
                p.is_active && (
                  <Badge variant="outline" className="ml-1.5 border-warning">
                    total belum diisi
                  </Badge>
                )
              )}
            </span>
          );
        },
      },
      {
        accessorKey: "peran_kpi",
        header: "Peran KPI",
        cell: ({ getValue }) => (getValue() === "gdp" ? <Badge className="bg-accent text-accent-foreground">EC GDP</Badge> : kosong),
      },
      {
        accessorKey: "prioritas",
        header: "Prioritas",
        cell: ({ getValue }) => {
          const v = getValue<"p1" | "p2" | null>();
          return v ? <Badge className="bg-primary text-primary-foreground">{v.toUpperCase()}</Badge> : kosong;
        },
      },
      status,
    ];
  }

  return [
    urutan,
    kode,
    nama,
    { accessorKey: "sub_kategori", header: "Sub-kategori", cell: ({ getValue }) => getValue<string | null>() ?? kosong },
    { accessorKey: "satuan", header: "Satuan" },
    harga,
    {
      accessorKey: "peran_kpi",
      header: "KPI Kopi",
      cell: ({ getValue }) => (getValue() === "kopi" ? <Badge className="bg-accent text-accent-foreground">KPI Kopi</Badge> : kosong),
    },
    status,
  ];
}

export function TabelProduk({ data, kategori, hariIni }: { data: BarisProduk[]; kategori: KategoriProduk; hariIni: string }) {
  const [cari, setCari] = useState("");
  const [filterKolom, setFilterKolom] = useState<ColumnFiltersState>([]);
  const [urutan, setUrutan] = useState<SortingState>([{ id: "urutan", desc: false }]);

  const [formBuka, setFormBuka] = useState(false);
  const [dipilih, setDipilih] = useState<BarisProduk | null>(null);
  const [ubahHarga, setUbahHarga] = useState<BarisProduk | null>(null);
  const [riwayat, setRiwayat] = useState<BarisProduk | null>(null);
  const [konfirmasi, setKonfirmasi] = useState<Konfirmasi | null>(null);
  const [sedangProses, mulai] = useTransition();

  const urutanBerikutnya = useMemo(() => data.reduce((m, p) => Math.max(m, p.urutan), 0) + 1, [data]);
  const saran = useMemo(() => {
    const unik = (daftar: (string | null)[]) => [...new Set(daftar.filter((s): s is string => !!s))].sort();
    return { subKategori: unik(data.map((p) => p.sub_kategori)), satuan: unik(data.map((p) => p.satuan)) };
  }, [data]);

  const kolom = useMemo<ColumnDef<BarisProduk>[]>(
    () => [
      ...kolomKategori(kategori),
      {
        id: "aksi",
        cell: ({ row }) => {
          const p = row.original;
          return (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-9 data-[state=open]:bg-muted">
                  <MoreHorizontal />
                  <span className="sr-only">Aksi untuk {p.nama}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => {
                    setDipilih(p);
                    setFormBuka(true);
                  }}
                >
                  <Pencil /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUbahHarga(p)}>
                  <Tag /> Ubah harga
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setRiwayat(p)}>
                  <History /> Riwayat harga
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {p.is_active ? (
                  <DropdownMenuItem onClick={() => setKonfirmasi({ jenis: "nonaktif", produk: p })}>
                    <CircleOff /> Nonaktifkan
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => setKonfirmasi({ jenis: "aktif", produk: p })}>
                    <CircleCheck /> Aktifkan kembali
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem variant="destructive" onClick={() => setKonfirmasi({ jenis: "hapus", produk: p })}>
                  <Trash2 /> Hapus
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [kategori],
  );

  // TanStack Table v8 belum kompatibel dengan React Compiler; komponen ini memang tidak di-memo.
  // eslint-disable-next-line react-hooks/incompatible-library
  const tabel = useReactTable({
    data,
    columns: kolom,
    state: { globalFilter: cari, columnFilters: filterKolom, sorting: urutan },
    onGlobalFilterChange: setCari,
    onColumnFiltersChange: setFilterKolom,
    onSortingChange: setUrutan,
    globalFilterFn: cariProduk,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 20 } },
    autoResetPageIndex: true,
  });

  const filterStatus = (tabel.getColumn("status")?.getFilterValue() as string | undefined) ?? "semua";
  const adaFilter = cari !== "" || filterStatus !== "semua";
  const halaman = tabel.getState().pagination.pageIndex + 1;
  const totalHalaman = Math.max(1, tabel.getPageCount());

  function jalankanKonfirmasi() {
    if (!konfirmasi) return;
    const { jenis, produk } = konfirmasi;
    mulai(async () => {
      let hasil: HasilAksiProduk;
      if (jenis === "hapus") hasil = await hapusProduk(produk.id);
      else hasil = await ubahStatusProduk(produk.id, jenis === "aktif");

      setKonfirmasi(null);
      if (!hasil.ok) {
        toast.error(hasil.pesan);
        return;
      }
      toast.success(hasil.pesan, { duration: 8000 });
      if (hasil.peringatan) toast.warning(hasil.peringatan, { duration: 10000 });
    });
  }

  const formProps = {
    buka: formBuka,
    onBukaBerubah: setFormBuka,
    produk: dipilih,
    urutanBerikutnya,
    hariIni,
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari nama atau kode…"
              className="h-9 pl-8"
              aria-label="Cari nama atau kode produk"
            />
          </div>
          <Select
            value={filterStatus}
            onValueChange={(v) => tabel.getColumn("status")?.setFilterValue(v === "semua" ? undefined : v)}
          >
            <SelectTrigger className="h-9! w-36" aria-label="Filter status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semua">Semua status</SelectItem>
              <SelectItem value="aktif">Aktif</SelectItem>
              <SelectItem value="nonaktif">Nonaktif</SelectItem>
            </SelectContent>
          </Select>
          {adaFilter && (
            <Button
              variant="ghost"
              className="h-9"
              onClick={() => {
                setCari("");
                tabel.resetColumnFilters();
              }}
            >
              Reset <X />
            </Button>
          )}
        </div>
        <Button
          className="h-9"
          onClick={() => {
            setDipilih(null);
            setFormBuka(true);
          }}
        >
          <Plus /> Tambah produk
        </Button>
      </div>

      {/* Tabel */}
      <div className="overflow-hidden rounded-lg border bg-background">
        <Table>
          <TableHeader>
            {tabel.getHeaderGroups().map((grup) => (
              <TableRow key={grup.id}>
                {grup.headers.map((h) => (
                  <TableHead key={h.id} className="whitespace-nowrap">
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {tabel.getRowModel().rows.length ? (
              tabel.getRowModel().rows.map((baris) => (
                <TableRow key={baris.id} className={baris.original.is_active ? undefined : "text-muted-foreground"}>
                  {baris.getVisibleCells().map((sel) => (
                    <TableCell key={sel.id}>{flexRender(sel.column.columnDef.cell, sel.getContext())}</TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={kolom.length} className="h-24 text-center text-muted-foreground">
                  {data.length ? "Tidak ada produk yang cocok." : "Belum ada produk. Klik Tambah produk."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Paginasi */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">{tabel.getFilteredRowModel().rows.length} produk</p>
        <div className="flex items-center gap-2">
          <Select value={String(tabel.getState().pagination.pageSize)} onValueChange={(v) => tabel.setPageSize(Number(v))}>
            <SelectTrigger className="h-9! w-20" aria-label="Baris per halaman">
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {[10, 20, 50].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="px-1 whitespace-nowrap">
            Hal. {halaman} / {totalHalaman}
          </span>
          <Button variant="outline" size="icon" className="hidden size-9 sm:inline-flex" onClick={() => tabel.setPageIndex(0)} disabled={!tabel.getCanPreviousPage()}>
            <ChevronsLeft />
            <span className="sr-only">Halaman pertama</span>
          </Button>
          <Button variant="outline" size="icon" className="size-9" onClick={() => tabel.previousPage()} disabled={!tabel.getCanPreviousPage()}>
            <ChevronLeft />
            <span className="sr-only">Halaman sebelumnya</span>
          </Button>
          <Button variant="outline" size="icon" className="size-9" onClick={() => tabel.nextPage()} disabled={!tabel.getCanNextPage()}>
            <ChevronRight />
            <span className="sr-only">Halaman berikutnya</span>
          </Button>
          <Button variant="outline" size="icon" className="hidden size-9 sm:inline-flex" onClick={() => tabel.setPageIndex(tabel.getPageCount() - 1)} disabled={!tabel.getCanNextPage()}>
            <ChevronsRight />
            <span className="sr-only">Halaman terakhir</span>
          </Button>
        </div>
      </div>

      {kategori === "rokok" ? (
        <DialogFormRokok {...formProps} />
      ) : (
        <DialogFormGonusa {...formProps} saranSubKategori={saran.subKategori} saranSatuan={saran.satuan} />
      )}
      <DialogUbahHarga produk={ubahHarga} hariIni={hariIni} onTutup={() => setUbahHarga(null)} />
      <DialogRiwayatHarga produk={riwayat} hariIni={hariIni} onTutup={() => setRiwayat(null)} />

      <AlertDialog open={!!konfirmasi} onOpenChange={(b) => !b && !sedangProses && setKonfirmasi(null)}>
        <AlertDialogContent>
          {konfirmasi && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{TEKS_KONFIRMASI[konfirmasi.jenis].judul}</AlertDialogTitle>
                <AlertDialogDescription>
                  <span className="font-medium text-foreground">
                    {konfirmasi.produk.nama} ({konfirmasi.produk.kode})
                  </span>
                  . {TEKS_KONFIRMASI[konfirmasi.jenis].isi}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
                <Button
                  variant={konfirmasi.jenis === "aktif" ? "default" : "destructive"}
                  onClick={jalankanKonfirmasi}
                  disabled={sedangProses}
                >
                  {sedangProses && <Loader2 className="animate-spin" />}
                  {TEKS_KONFIRMASI[konfirmasi.jenis].tombol}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
