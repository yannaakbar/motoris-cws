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
  BellRing,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Plus,
  Search,
  UserCheck,
  UserPen,
  UserX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  aktifkanKaryawan,
  kirimNotifikasiUjiKaryawan,
  nonaktifkanKaryawan,
  resetPasswordKaryawan,
  type HasilAksiKaryawan,
} from "@/app/admin/karyawan/actions";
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
import { PESAN_GAGAL_TERHUBUNG } from "@/lib/auth/konstanta";
import { LABEL_BANK, type BarisKaryawan } from "@/lib/validasi/karyawan";
import { DialogFormKaryawan } from "./dialog-form-karyawan";
import { DialogPassword, type InfoPassword } from "./dialog-password";

type Konfirmasi = { jenis: "nonaktif" | "aktif" | "reset"; karyawan: BarisKaryawan };

const TEKS_KONFIRMASI: Record<Konfirmasi["jenis"], { judul: string; isi: string; tombol: string }> = {
  nonaktif: {
    judul: "Nonaktifkan karyawan?",
    isi: "Akun tidak bisa login dan sesi yang sedang berjalan langsung diakhiri. Data lama tetap tersimpan.",
    tombol: "Nonaktifkan",
  },
  aktif: {
    judul: "Aktifkan kembali?",
    isi: "Karyawan bisa login lagi dengan password terakhirnya.",
    tombol: "Aktifkan",
  },
  reset: {
    judul: "Reset password?",
    isi: "Password lama tidak berlaku, sesi yang berjalan diakhiri, dan karyawan wajib mengganti password saat login.",
    tombol: "Reset password",
  },
};

// Pencarian nama atau ID karyawan.
const cariNamaAtauId: FilterFn<BarisKaryawan> = (row, _kolom, nilai: string) => {
  const q = nilai.trim().toLowerCase();
  if (!q) return true;
  return row.original.nama.toLowerCase().includes(q) || row.original.id_karyawan.toLowerCase().includes(q);
};

function BadgeStatus({ status }: { status: BarisKaryawan["status"] }) {
  return status === "aktif" ? (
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

export function TabelKaryawan({
  data,
  saranId,
  perangkat = {},
}: {
  data: BarisKaryawan[];
  saranId: string;
  /** Jumlah perangkat yang berlangganan notifikasi per karyawan_id. */
  perangkat?: Record<string, number>;
}) {
  const [cari, setCari] = useState("");
  const [filterKolom, setFilterKolom] = useState<ColumnFiltersState>([]);
  const [urutan, setUrutan] = useState<SortingState>([{ id: "id_karyawan", desc: false }]);

  const [formBuka, setFormBuka] = useState(false);
  const [dipilih, setDipilih] = useState<BarisKaryawan | null>(null);
  const [konfirmasi, setKonfirmasi] = useState<Konfirmasi | null>(null);
  const [infoPassword, setInfoPassword] = useState<InfoPassword | null>(null);
  const [sedangProses, mulai] = useTransition();

  const kolom = useMemo<ColumnDef<BarisKaryawan>[]>(
    () => [
      {
        accessorKey: "id_karyawan",
        header: ({ column }) => (
          <JudulUrut judul="ID" arah={column.getIsSorted()} onKlik={() => column.toggleSorting()} />
        ),
        cell: ({ getValue }) => <span className="font-mono text-xs">{getValue<string>()}</span>,
      },
      {
        accessorKey: "nama",
        header: ({ column }) => (
          <JudulUrut judul="Nama" arah={column.getIsSorted()} onKlik={() => column.toggleSorting()} />
        ),
        cell: ({ row }) => (
          <div className="min-w-32">
            <div className="font-medium">{row.original.nama}</div>
            <div className="text-xs text-muted-foreground">{row.original.email}</div>
          </div>
        ),
      },
      { accessorKey: "jabatan", header: "Jabatan", cell: ({ getValue }) => getValue<string | null>() ?? "—" },
      { accessorKey: "dso", header: "DSO", cell: ({ getValue }) => getValue<string | null>() ?? "—" },
      { accessorKey: "no_hp", header: "No HP", cell: ({ getValue }) => getValue<string | null>() ?? "—" },
      {
        accessorKey: "bank",
        header: "Bank",
        cell: ({ row }) =>
          row.original.bank ? (
            <div>
              <div>{LABEL_BANK[row.original.bank]}</div>
              {row.original.no_rek && <div className="font-mono text-xs text-muted-foreground">{row.original.no_rek}</div>}
            </div>
          ) : (
            "—"
          ),
      },
      {
        accessorKey: "status",
        header: "Status",
        filterFn: "equalsString",
        cell: ({ getValue }) => <BadgeStatus status={getValue<BarisKaryawan["status"]>()} />,
      },
      {
        id: "aksi",
        cell: ({ row }) => {
          const k = row.original;
          return (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-9 data-[state=open]:bg-muted">
                  <MoreHorizontal />
                  <span className="sr-only">Aksi untuk {k.nama}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => {
                    setDipilih(k);
                    setFormBuka(true);
                  }}
                >
                  <UserPen /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setKonfirmasi({ jenis: "reset", karyawan: k })}>
                  <KeyRound /> Reset password
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={k.status !== "aktif" || !perangkat[k.id]}
                  onClick={() => kirimUji(k)}
                >
                  <BellRing /> Kirim notifikasi uji
                  <span className="ml-auto text-xs text-muted-foreground">{perangkat[k.id] ?? 0}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {k.status === "aktif" ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setKonfirmasi({ jenis: "nonaktif", karyawan: k })}
                  >
                    <UserX /> Nonaktifkan
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => setKonfirmasi({ jenis: "aktif", karyawan: k })}>
                    <UserCheck /> Aktifkan kembali
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [perangkat],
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
    globalFilterFn: cariNamaAtauId,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
    autoResetPageIndex: true,
  });

  const filterStatus = (tabel.getColumn("status")?.getFilterValue() as string | undefined) ?? "semua";
  const adaFilter = cari !== "" || filterStatus !== "semua";
  const halaman = tabel.getState().pagination.pageIndex + 1;
  const totalHalaman = Math.max(1, tabel.getPageCount());

  function kirimUji(karyawan: BarisKaryawan) {
    const id = toast.loading(`Mengirim notifikasi uji ke ${karyawan.nama}…`);
    void (async () => {
      let hasil: HasilAksiKaryawan;
      try {
        hasil = await kirimNotifikasiUjiKaryawan(karyawan.id);
      } catch {
        hasil = { ok: false, pesan: PESAN_GAGAL_TERHUBUNG };
      }
      if (hasil.ok) toast.success(hasil.pesan, { id });
      else toast.error(hasil.pesan, { id });
    })();
  }

  function jalankanKonfirmasi() {
    if (!konfirmasi) return;
    const { jenis, karyawan } = konfirmasi;
    mulai(async () => {
      let hasil: HasilAksiKaryawan;
      try {
        if (jenis === "nonaktif") hasil = await nonaktifkanKaryawan(karyawan.id);
        else if (jenis === "aktif") hasil = await aktifkanKaryawan(karyawan.id);
        else hasil = await resetPasswordKaryawan(karyawan.id);
      } catch {
        // Jaringan putus / respons server tak terduga: jangan crash halaman.
        hasil = { ok: false, pesan: PESAN_GAGAL_TERHUBUNG };
      }

      setKonfirmasi(null);
      if (!hasil.ok) {
        toast.error(hasil.pesan);
        return;
      }
      if (hasil.info) toast.info(hasil.pesan);
      else toast.success(hasil.pesan);
      if (hasil.passwordSementara) {
        setInfoPassword({ nama: karyawan.nama, email: karyawan.email, password: hasil.passwordSementara });
      }
    });
  }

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
              placeholder="Cari nama atau ID…"
              className="h-9 pl-8"
              aria-label="Cari nama atau ID karyawan"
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
          <Plus /> Tambah karyawan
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
                <TableRow key={baris.id} className={baris.original.status === "nonaktif" ? "text-muted-foreground" : undefined}>
                  {baris.getVisibleCells().map((sel) => (
                    <TableCell key={sel.id}>{flexRender(sel.column.columnDef.cell, sel.getContext())}</TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={kolom.length} className="h-24 text-center text-muted-foreground">
                  {data.length ? "Tidak ada karyawan yang cocok." : "Belum ada karyawan. Klik Tambah karyawan."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Paginasi */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">{tabel.getFilteredRowModel().rows.length} karyawan</p>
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

      <DialogFormKaryawan
        buka={formBuka}
        onBukaBerubah={setFormBuka}
        karyawan={dipilih}
        saranId={saranId}
        onPassword={setInfoPassword}
      />

      <AlertDialog open={!!konfirmasi} onOpenChange={(b) => !b && !sedangProses && setKonfirmasi(null)}>
        <AlertDialogContent>
          {konfirmasi && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{TEKS_KONFIRMASI[konfirmasi.jenis].judul}</AlertDialogTitle>
                <AlertDialogDescription>
                  <span className="font-medium text-foreground">
                    {konfirmasi.karyawan.nama} ({konfirmasi.karyawan.id_karyawan})
                  </span>
                  . {TEKS_KONFIRMASI[konfirmasi.jenis].isi}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={sedangProses}>Batal</AlertDialogCancel>
                <Button
                  variant={konfirmasi.jenis === "nonaktif" ? "destructive" : "default"}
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

      <DialogPassword info={infoPassword} onTutup={() => setInfoPassword(null)} />
    </div>
  );
}
