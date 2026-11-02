"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { editProdukRokok, tambahProdukRokok } from "@/app/admin/_produk/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaRokok, skemaRokokBaru, type BarisProduk, type InputRokok } from "@/lib/validasi/produk";
import { Centang, Field, InputRupiah } from "./bagian-form";

type Props = {
  buka: boolean;
  onBukaBerubah: (buka: boolean) => void;
  /** null = tambah produk baru */
  produk: BarisProduk | null;
  urutanBerikutnya: number;
  hariIni: string;
};

// Radix Select tidak menerima value "", jadi "kosong" dipakai untuk isi per bal tidak diisi.
const ISI_KOSONG = "kosong";
const BUKAN_PRIORITAS = "bukan";

function nilaiAwal(p: BarisProduk | null, urutan: number, hariIni: string): InputRokok {
  return {
    kode: p?.kode ?? "",
    nama: p?.nama ?? "",
    nama_cetak: p?.nama_cetak ?? "",
    isi_per_bal: p?.isi_per_bal === 200 ? "200" : p?.isi_per_bal === 100 ? "100" : "",
    is_flat: p?.is_flat ?? false,
    flat_per_motoris: p?.flat_per_motoris != null ? String(p.flat_per_motoris) : "",
    flat_total_gudang: p?.flat_total_gudang != null ? String(p.flat_total_gudang) : "",
    gdp: p?.peran_kpi === "gdp",
    prioritas: p?.prioritas ?? "",
    urutan: String(p?.urutan ?? urutan),
    harga: "",
    berlaku_mulai: hariIni,
  };
}

function IsiForm({ produk, urutanBerikutnya, hariIni, onSelesai }: Omit<Props, "buka" | "onBukaBerubah"> & { onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputRokok>(() => nilaiAwal(produk, urutanBerikutnya, hariIni));
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();
  const modeEdit = !!produk;

  function ubah<K extends keyof InputRokok>(kunci: K, v: InputRokok[K]) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = (modeEdit ? skemaRokok : skemaRokokBaru).safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = modeEdit ? await editProdukRokok(produk.id, nilai) : await tambahProdukRokok(nilai);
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

  const input = (kunci: "kode" | "nama" | "nama_cetak" | "flat_per_motoris" | "flat_total_gudang" | "urutan", props: React.ComponentProps<typeof Input> = {}) => (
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
        <Field
          id="kode"
          label="Kode"
          galat={galat.kode}
          bantuan={modeEdit ? "Kosongkan untuk tetap memakai kode lama." : "Kosongkan untuk kode otomatis (RKK001, ...)."}
        >
          {input("kode", { autoCapitalize: "characters", className: "h-10 uppercase", placeholder: modeEdit ? produk.kode : "Otomatis" })}
        </Field>
        <Field id="urutan" label="Urutan" galat={galat.urutan} bantuan="Urutan di form rekap, export, dan cetak.">
          {input("urutan", { inputMode: "numeric" })}
        </Field>
        <Field id="nama" label="Nama" wajib galat={galat.nama}>
          {input("nama", { placeholder: "mis. D SUPER" })}
        </Field>
        <Field id="nama_cetak" label="Nama cetak" galat={galat.nama_cetak} bantuan="Nama brand di cetak bon. Kosong = pakai nama.">
          {input("nama_cetak", { placeholder: "mis. D SUPER 12" })}
        </Field>
        <Field id="isi_per_bal" label="Isi per bal" galat={galat.isi_per_bal} bantuan="Satuan rokok selalu bks; 1 slop = 10 bks.">
          <Select
            value={nilai.isi_per_bal || ISI_KOSONG}
            onValueChange={(v) => ubah("isi_per_bal", v === ISI_KOSONG ? "" : (v as "200" | "100"))}
            disabled={sedangProses}
          >
            <SelectTrigger id="isi_per_bal" className="h-10! w-full" aria-invalid={galat.isi_per_bal ? true : undefined}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ISI_KOSONG}>Belum diisi</SelectItem>
              <SelectItem value="200">200 bks</SelectItem>
              <SelectItem value="100">100 bks</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field id="prioritas" label="Prioritas" galat={galat.prioritas} bantuan="Label di form rekap & laporan. EC P1/P2 tetap diisi manual motoris.">
          <Select
            value={nilai.prioritas || BUKAN_PRIORITAS}
            onValueChange={(v) => ubah("prioritas", v === BUKAN_PRIORITAS ? "" : (v as "p1" | "p2"))}
            disabled={sedangProses}
          >
            <SelectTrigger id="prioritas" className="h-10! w-full" aria-invalid={galat.prioritas ? true : undefined}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={BUKAN_PRIORITAS}>Bukan prioritas</SelectItem>
              <SelectItem value="p1">P1 (Prioritas 1)</SelectItem>
              <SelectItem value="p2">P2 (Prioritas 2)</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="space-y-3">
        <Centang
          id="is_flat"
          label="Produk flat"
          keterangan="Stok awal cetak = flat per motoris × jumlah motoris yang di-generate."
          dicentang={nilai.is_flat}
          onUbah={(v) => ubah("is_flat", v)}
          disabled={sedangProses}
        />
        {nilai.is_flat && (
          <>
            <Field id="flat_per_motoris" label="Flat per motoris (bks)" wajib galat={galat.flat_per_motoris} className="sm:w-1/2">
              {input("flat_per_motoris", { inputMode: "numeric", placeholder: "mis. 10" })}
            </Field>
            <Field
              id="flat_total_gudang"
              label="Flat total gudang (bawaan)"
              galat={galat.flat_total_gudang}
              bantuan="Opsional. Angka total keluar gudang per hari, terisi otomatis saat generate bon awal dan bisa diubah per hari. Kosong = stok awal memakai flat per motoris × jumlah motoris."
              className="sm:w-1/2"
            >
              {input("flat_total_gudang", { inputMode: "numeric", placeholder: "mis. 500" })}
            </Field>
          </>
        )}
        <Centang
          id="gdp"
          label="Dihitung sebagai EC GDP"
          keterangan="EC produk ini masuk KPI EC GDP."
          dicentang={nilai.gdp}
          onUbah={(v) => ubah("gdp", v)}
          disabled={sedangProses}
        />
      </div>

      {!modeEdit && (
        <div className="grid gap-3 rounded-md bg-muted/50 p-3 sm:grid-cols-2">
          <Field id="harga" label="Harga awal per bks" wajib galat={galat.harga}>
            <InputRupiah id="harga" nilai={nilai.harga} onUbah={(v) => ubah("harga", v)} galat={galat.harga} disabled={sedangProses} />
          </Field>
          <Field id="berlaku_mulai" label="Berlaku mulai" wajib galat={galat.berlaku_mulai}>
            <Input
              id="berlaku_mulai"
              type="date"
              value={nilai.berlaku_mulai}
              onChange={(e) => ubah("berlaku_mulai", e.target.value)}
              aria-invalid={galat.berlaku_mulai ? true : undefined}
              className="h-10"
              disabled={sedangProses}
            />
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

export function DialogFormRokok({ buka, onBukaBerubah, produk, urutanBerikutnya, hariIni }: Props) {
  return (
    <Dialog open={buka} onOpenChange={onBukaBerubah}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{produk ? "Edit produk rokok" : "Tambah produk rokok"}</DialogTitle>
          <DialogDescription>
            {produk ? `Ubah data ${produk.nama}. Harga diubah lewat menu Ubah harga.` : "Produk baru wajib punya harga awal."}
          </DialogDescription>
        </DialogHeader>
        {buka && (
          <IsiForm
            key={produk?.id ?? "baru"}
            produk={produk}
            urutanBerikutnya={urutanBerikutnya}
            hariIni={hariIni}
            onSelesai={() => onBukaBerubah(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
