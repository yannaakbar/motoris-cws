"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, Loader2, MoreVertical, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { bukaKembaliCek, hapusDaftarCek, selesaikanCek, ubahDaftarCek, type HasilAksiCek } from "@/app/admin/cek-outlet/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { skemaDaftarCek, type DetailCek } from "@/lib/validasi/cek-outlet";

type Dialogan = "ubah" | "selesai" | "buka" | "hapus" | null;

/** Menu aksi daftar cek: ubah nama/tanggal, selesaikan / buka kembali, hapus (hanya bila belum ada hasil). */
export function AksiDaftarCek({ cek, belum, bolehHapus }: { cek: DetailCek["cek"]; belum: number; bolehHapus: boolean }) {
  const router = useRouter();
  const [buka, setBuka] = useState<Dialogan>(null);
  const [nama, setNama] = useState(cek.nama);
  const [tanggal, setTanggal] = useState(cek.tanggal_rencana);
  const [galat, setGalat] = useState<string | undefined>();
  const [sedang, mulai] = useTransition();
  const selesai = cek.status === "selesai";

  function jalankan(aksi: () => Promise<HasilAksiCek>, sesudah?: () => void) {
    mulai(async () => {
      const h = await aksi();
      if (!h.ok) {
        toast.error(h.pesan);
        return;
      }
      toast.success(h.pesan);
      setBuka(null);
      if (sesudah) sesudah();
      else router.refresh();
    });
  }

  function simpanUbah() {
    const c = skemaDaftarCek.safeParse({ nama, tanggal_rencana: tanggal });
    if (!c.success) {
      setGalat(c.error.issues[0].message);
      return;
    }
    jalankan(() => ubahDaftarCek(cek.id, c.data));
  }

  const isi: Record<Exclude<Dialogan, null | "ubah">, { judul: string; teks: string; tombol: string; aksi: () => void; bahaya?: boolean }> = {
    selesai: {
      judul: "Selesaikan daftar cek?",
      teks:
        belum > 0
          ? `Masih ada ${belum} outlet yang belum dikunjungi; statusnya tetap Belum. Daftar terkunci sampai dibuka kembali.`
          : "Semua outlet sudah dikunjungi. Daftar terkunci sampai dibuka kembali.",
      tombol: "Selesaikan",
      aksi: () => jalankan(() => selesaikanCek(cek.id)),
    },
    buka: {
      judul: "Buka kembali daftar cek?",
      teks: "Hasil cek bisa dicatat, dikoreksi, dan urutan bisa diubah lagi.",
      tombol: "Buka kembali",
      aksi: () => jalankan(() => bukaKembaliCek(cek.id)),
    },
    hapus: {
      judul: "Hapus daftar cek?",
      teks: `${cek.nama} dan seluruh outletnya dihapus dari daftar (data outlet tidak terhapus). Tercatat di audit.`,
      tombol: "Hapus",
      bahaya: true,
      aksi: () => jalankan(() => hapusDaftarCek(cek.id), () => router.push("/admin/cek-outlet")),
    },
  };
  const konfirmasi = buka && buka !== "ubah" ? isi[buka] : null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Aksi daftar cek">
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {!selesai && (
            <DropdownMenuItem className="min-h-11" onSelect={() => setBuka("ubah")}>
              <Pencil /> Ubah nama & tanggal
            </DropdownMenuItem>
          )}
          {selesai ? (
            <DropdownMenuItem className="min-h-11" onSelect={() => setBuka("buka")}>
              <RotateCcw /> Buka kembali
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem className="min-h-11" onSelect={() => setBuka("selesai")}>
              <CheckCheck /> Selesaikan
            </DropdownMenuItem>
          )}
          {bolehHapus && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="min-h-11 text-destructive" onSelect={() => setBuka("hapus")}>
                <Trash2 /> Hapus daftar
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={buka === "ubah"} onOpenChange={(b) => !sedang && setBuka(b ? "ubah" : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah daftar cek</DialogTitle>
            <DialogDescription>Nama dan tanggal rencana.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field id="ubah-nama" label="Nama daftar" wajib galat={galat}>
              <Input
                id="ubah-nama"
                value={nama}
                maxLength={100}
                className="h-11"
                onChange={(e) => {
                  setNama(e.target.value);
                  setGalat(undefined);
                }}
              />
            </Field>
            <Field id="ubah-tanggal" label="Tanggal rencana" wajib>
              <Input id="ubah-tanggal" type="date" value={tanggal} className="h-11" onChange={(e) => setTanggal(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11" onClick={() => setBuka(null)} disabled={sedang}>
              Batal
            </Button>
            <Button type="button" className="h-11" onClick={simpanUbah} disabled={sedang}>
              {sedang && <Loader2 className="animate-spin" />} Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!konfirmasi} onOpenChange={(b) => !sedang && !b && setBuka(null)}>
        <DialogContent>
          {konfirmasi && (
            <>
              <DialogHeader>
                <DialogTitle>{konfirmasi.judul}</DialogTitle>
                <DialogDescription>{konfirmasi.teks}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" className="h-11" onClick={() => setBuka(null)} disabled={sedang}>
                  Batal
                </Button>
                <Button type="button" variant={konfirmasi.bahaya ? "destructive" : "default"} className="h-11" onClick={konfirmasi.aksi} disabled={sedang}>
                  {sedang && <Loader2 className="animate-spin" />} {konfirmasi.tombol}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
