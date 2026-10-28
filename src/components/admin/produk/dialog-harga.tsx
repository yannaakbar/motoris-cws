"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { ambilRiwayatHarga, koreksiHargaProduk, ubahHargaProduk } from "@/app/admin/_produk/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  skemaKoreksiHarga,
  skemaUbahHarga,
  type BarisProduk,
  type BarisRiwayatHarga,
  type InputKoreksiHarga,
  type InputUbahHarga,
} from "@/lib/validasi/produk";
import { Field, InputRupiah } from "./bagian-form";

// ---------- Ubah harga (baris baru) ----------
function FormUbahHarga({ produk, hariIni, onSelesai }: { produk: BarisProduk; hariIni: string; onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputUbahHarga>({ produk_id: produk.id, harga: "", berlaku_mulai: hariIni });
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function ubah(kunci: "harga" | "berlaku_mulai", v: string) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaUbahHarga.safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = await ubahHargaProduk(nilai);
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
      onSelesai();
    });
  }

  // Tanggal ISO (YYYY-MM-DD) bisa dibandingkan sebagai teks.
  const mundur = nilai.berlaku_mulai !== "" && nilai.berlaku_mulai < hariIni;

  return (
    <form onSubmit={kirim} noValidate className="space-y-4">
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}
      <p className="text-sm">
        Harga berlaku sekarang: <span className="font-semibold tabular-nums">{formatRupiah(produk.harga_berlaku)}</span> / {produk.satuan}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="harga_baru" label="Harga baru" wajib galat={galat.harga}>
          <InputRupiah id="harga_baru" nilai={nilai.harga} onUbah={(v) => ubah("harga", v)} galat={galat.harga} disabled={sedangProses} />
        </Field>
        <Field id="berlaku_baru" label="Berlaku mulai" wajib galat={galat.berlaku_mulai}>
          <Input
            id="berlaku_baru"
            type="date"
            value={nilai.berlaku_mulai}
            onChange={(e) => ubah("berlaku_mulai", e.target.value)}
            aria-invalid={galat.berlaku_mulai ? true : undefined}
            className="h-10"
            disabled={sedangProses}
          />
        </Field>
      </div>
      {mundur && (
        <Alert className="border-warning">
          <AlertDescription>
            Tanggal berlaku sebelum hari ini. Rekap yang sudah tersimpan tidak berubah, tetapi rekap baru atau koreksi untuk tanggal
            tersebut akan memakai harga ini.
          </AlertDescription>
        </Alert>
      )}
      <p className="text-xs text-muted-foreground">Harga lama tetap tersimpan sebagai riwayat.</p>
      <DialogFooter>
        <Button type="submit" disabled={sedangProses} className="h-10">
          {sedangProses && <Loader2 className="animate-spin" />}
          Simpan harga baru
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DialogUbahHarga({ produk, hariIni, onTutup }: { produk: BarisProduk | null; hariIni: string; onTutup: () => void }) {
  return (
    <Dialog open={!!produk} onOpenChange={(b) => !b && onTutup()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ubah harga</DialogTitle>
          <DialogDescription>{produk ? `${produk.nama} (${produk.kode})` : ""}</DialogDescription>
        </DialogHeader>
        {produk && <FormUbahHarga key={produk.id} produk={produk} hariIni={hariIni} onSelesai={onTutup} />}
      </DialogContent>
    </Dialog>
  );
}

// ---------- Riwayat & koreksi ----------
function FormKoreksi({ baris, onBatal, onSelesai }: { baris: BarisRiwayatHarga; onBatal: () => void; onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputKoreksiHarga>({
    harga_id: baris.id,
    harga: String(baris.harga),
    berlaku_mulai: baris.berlaku_mulai,
    alasan: "",
  });
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function ubah(kunci: "harga" | "berlaku_mulai" | "alasan", v: string) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaKoreksiHarga.safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      return;
    }
    if (cek.data.harga === baris.harga && cek.data.berlaku_mulai === baris.berlaku_mulai) {
      setPesan("Tidak ada yang diubah.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = await koreksiHargaProduk(nilai);
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
      onSelesai();
    });
  }

  return (
    <form onSubmit={kirim} noValidate className="space-y-3 rounded-md border bg-muted/40 p-3">
      <p className="text-sm font-medium">
        Koreksi salah ketik: {formatRupiah(baris.harga)} · {formatTanggal(baris.berlaku_mulai)}
      </p>
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="koreksi_harga" label="Harga" wajib galat={galat.harga}>
          <InputRupiah id="koreksi_harga" nilai={nilai.harga} onUbah={(v) => ubah("harga", v)} galat={galat.harga} disabled={sedangProses} />
        </Field>
        <Field id="koreksi_tanggal" label="Berlaku mulai" wajib galat={galat.berlaku_mulai}>
          <Input
            id="koreksi_tanggal"
            type="date"
            value={nilai.berlaku_mulai}
            onChange={(e) => ubah("berlaku_mulai", e.target.value)}
            aria-invalid={galat.berlaku_mulai ? true : undefined}
            className="h-10"
            disabled={sedangProses}
          />
        </Field>
        <Field id="koreksi_alasan" label="Alasan koreksi" wajib galat={galat.alasan} className="sm:col-span-2">
          <Textarea
            id="koreksi_alasan"
            value={nilai.alasan}
            onChange={(e) => ubah("alasan", e.target.value)}
            placeholder="mis. Salah ketik, seharusnya 22.950"
            aria-invalid={galat.alasan ? true : undefined}
            rows={2}
            disabled={sedangProses}
          />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        Tercatat di audit log. Rekap yang sudah tersimpan tetap memakai harga lamanya (tidak dihitung ulang).
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="h-10" onClick={onBatal} disabled={sedangProses}>
          Batal
        </Button>
        <Button type="submit" className="h-10" disabled={sedangProses}>
          {sedangProses && <Loader2 className="animate-spin" />}
          Simpan koreksi
        </Button>
      </div>
    </form>
  );
}

function IsiRiwayat({ produk, hariIni }: { produk: BarisProduk; hariIni: string }) {
  const [riwayat, setRiwayat] = useState<BarisRiwayatHarga[] | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const [dikoreksi, setDikoreksi] = useState<BarisRiwayatHarga | null>(null);
  const [versi, setVersi] = useState(0);

  useEffect(() => {
    let batal = false;
    ambilRiwayatHarga(produk.id).then((hasil) => {
      if (batal) return;
      if (hasil.ok) {
        setRiwayat(hasil.data);
        setPesan(null);
      } else {
        setPesan(hasil.pesan);
      }
    });
    return () => {
      batal = true;
    };
  }, [produk.id, versi]);

  if (pesan) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{pesan}</AlertDescription>
      </Alert>
    );
  }
  if (!riwayat) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }

  // Baris yang berlaku hari ini = tanggal terbaru yang ≤ hari ini (riwayat urut tanggal menurun).
  const idBerlaku = riwayat.find((r) => r.berlaku_mulai <= hariIni)?.id;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Berlaku mulai</TableHead>
              <TableHead className="text-right">Harga</TableHead>
              <TableHead>Dibuat oleh</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {riwayat.length ? (
              riwayat.map((r) => (
                <TableRow key={r.id} data-state={dikoreksi?.id === r.id ? "selected" : undefined}>
                  <TableCell className="whitespace-nowrap">
                    {formatTanggal(r.berlaku_mulai)}
                    {r.id === idBerlaku && <Badge className="ml-2 bg-accent text-accent-foreground">Berlaku</Badge>}
                    {r.berlaku_mulai > hariIni && (
                      <Badge variant="outline" className="ml-2">
                        Akan datang
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(r.harga)}</TableCell>
                  <TableCell className="text-muted-foreground">{r.pembuat ?? "Data awal"}</TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon" className="size-9" onClick={() => setDikoreksi(r)}>
                      <Pencil />
                      <span className="sr-only">Koreksi harga {formatTanggal(r.berlaku_mulai)}</span>
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className="h-16 text-center text-muted-foreground">
                  Belum ada riwayat harga.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {dikoreksi && (
        <FormKoreksi
          key={dikoreksi.id}
          baris={dikoreksi}
          onBatal={() => setDikoreksi(null)}
          onSelesai={() => {
            setDikoreksi(null);
            setVersi((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}

export function DialogRiwayatHarga({ produk, hariIni, onTutup }: { produk: BarisProduk | null; hariIni: string; onTutup: () => void }) {
  return (
    <Dialog open={!!produk} onOpenChange={(b) => !b && onTutup()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Riwayat harga</DialogTitle>
          <DialogDescription>
            {produk ? `${produk.nama} (${produk.kode}) · per ${produk.satuan}. Ubah harga membuat baris baru; koreksi hanya untuk salah ketik.` : ""}
          </DialogDescription>
        </DialogHeader>
        {produk && <IsiRiwayat key={produk.id} produk={produk} hariIni={hariIni} />}
      </DialogContent>
    </Dialog>
  );
}
