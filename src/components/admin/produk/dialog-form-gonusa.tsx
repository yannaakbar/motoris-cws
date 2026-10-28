"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { editProdukGonusa, tambahProdukGonusa } from "@/app/admin/_produk/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaGonusa, skemaGonusaBaru, type BarisProduk, type InputGonusa } from "@/lib/validasi/produk";
import { Centang, Field, InputRupiah } from "./bagian-form";

type Props = {
  buka: boolean;
  onBukaBerubah: (buka: boolean) => void;
  /** null = tambah produk baru */
  produk: BarisProduk | null;
  urutanBerikutnya: number;
  hariIni: string;
  /** Saran isian dari data yang sudah ada */
  saranSubKategori: string[];
  saranSatuan: string[];
};

function nilaiAwal(p: BarisProduk | null, urutan: number, hariIni: string): InputGonusa {
  return {
    nama: p?.nama ?? "",
    sub_kategori: p?.sub_kategori ?? "",
    satuan: p?.satuan ?? "",
    kopi: p?.peran_kpi === "kopi",
    urutan: String(p?.urutan ?? urutan),
    harga: "",
    berlaku_mulai: hariIni,
  };
}

function IsiForm({
  produk,
  urutanBerikutnya,
  hariIni,
  saranSubKategori,
  saranSatuan,
  onSelesai,
}: Omit<Props, "buka" | "onBukaBerubah"> & { onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputGonusa>(() => nilaiAwal(produk, urutanBerikutnya, hariIni));
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();
  const modeEdit = !!produk;

  function ubah<K extends keyof InputGonusa>(kunci: K, v: InputGonusa[K]) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = (modeEdit ? skemaGonusa : skemaGonusaBaru).safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = modeEdit ? await editProdukGonusa(produk.id, nilai) : await tambahProdukGonusa(nilai);
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
      if (hasil.peringatan) toast.warning(hasil.peringatan, { duration: 10000 });
      onSelesai();
    });
  }

  const input = (kunci: "nama" | "sub_kategori" | "satuan" | "urutan" | "berlaku_mulai", props: React.ComponentProps<typeof Input> = {}) => (
    <Input
      id={kunci}
      value={nilai[kunci] ?? ""}
      onChange={(e) => ubah(kunci, e.target.value)}
      aria-invalid={galat[kunci] ? true : undefined}
      aria-describedby={galat[kunci] ? `${kunci}-galat` : undefined}
      className="h-10"
      autoComplete="off"
      disabled={sedangProses}
      {...props}
    />
  );

  return (
    <form onSubmit={kirim} noValidate className="space-y-4">
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="nama" label="Nama produk" wajib galat={galat.nama} className="sm:col-span-2">
          {input("nama", { placeholder: "mis. KOPI GSM" })}
        </Field>
        <Field id="sub_kategori" label="Sub-kategori" galat={galat.sub_kategori} bantuan="Opsional, mis. Kopi atau Minuman.">
          {input("sub_kategori", { list: "saran-sub-kategori" })}
          <datalist id="saran-sub-kategori">
            {saranSubKategori.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field id="satuan" label="Satuan" wajib galat={galat.satuan} bantuan="mis. renteng, pcs, botol.">
          {input("satuan", { list: "saran-satuan" })}
          <datalist id="saran-satuan">
            {saranSatuan.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field id="urutan" label="Urutan" galat={galat.urutan} bantuan="Urutan di form rekap, export, dan cetak.">
          {input("urutan", { inputMode: "numeric" })}
        </Field>
        <Field id="kode" label="Kode" bantuan={modeEdit ? undefined : "Dibuat otomatis (GNS001, ...)."}>
          <Input id="kode" value={produk?.kode ?? "Otomatis"} readOnly disabled className="h-10" />
        </Field>
      </div>

      <Centang
        id="kopi"
        label="Dihitung sebagai KPI Kopi"
        keterangan="QTY produk ini masuk KPI Kopi."
        dicentang={nilai.kopi}
        onUbah={(v) => ubah("kopi", v)}
        disabled={sedangProses}
      />

      {!modeEdit && (
        <div className="grid gap-3 rounded-md bg-muted/50 p-3 sm:grid-cols-2">
          <Field id="harga" label="Harga awal per satuan" wajib galat={galat.harga}>
            <InputRupiah id="harga" nilai={nilai.harga} onUbah={(v) => ubah("harga", v)} galat={galat.harga} disabled={sedangProses} />
          </Field>
          <Field id="berlaku_mulai" label="Berlaku mulai" wajib galat={galat.berlaku_mulai}>
            {input("berlaku_mulai", { type: "date" })}
          </Field>
        </div>
      )}

      <DialogFooter>
        <Button type="submit" disabled={sedangProses} className="h-10">
          {sedangProses && <Loader2 className="animate-spin" />}
          {modeEdit ? "Simpan perubahan" : "Tambah produk"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DialogFormGonusa({ buka, onBukaBerubah, produk, ...lain }: Props) {
  return (
    <Dialog open={buka} onOpenChange={onBukaBerubah}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{produk ? "Edit produk Gonusa" : "Tambah produk Gonusa"}</DialogTitle>
          <DialogDescription>
            {produk ? `Ubah data ${produk.nama}. Harga diubah lewat menu Ubah harga.` : "Produk baru wajib punya harga awal."}
          </DialogDescription>
        </DialogHeader>
        {buka && <IsiForm key={produk?.id ?? "baru"} produk={produk} {...lain} onSelesai={() => onBukaBerubah(false)} />}
      </DialogContent>
    </Dialog>
  );
}
