"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { editParameterGaji, tambahParameterGaji } from "@/app/admin/setting/actions";
import { Field, InputRupiah } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NAMA_BULAN } from "@/lib/format";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  FIELD_PERSEN_GAJI,
  FIELD_RUPIAH_GAJI,
  labelBerlakuSlip,
  skemaParameterGaji,
  type BarisParameterGaji,
  type InputParameterGaji,
} from "@/lib/validasi/setting";
import { PratinjauSlip } from "./pratinjau-slip";

/** mode "edit" = ubah baris; "baru" = baris baru, nilai disalin dari `sumber` (bila ada). */
export type TargetForm = { mode: "edit"; baris: BarisParameterGaji } | { mode: "baru"; sumber: BarisParameterGaji | null };

type Props = { target: TargetForm | null; onTutup: () => void; hariIni: string };

const persenKeTeks = (v: number) => String(v).replace(".", ",");

function nilaiAwal(target: TargetForm, hariIni: string): InputParameterGaji {
  const sumber = target.mode === "edit" ? target.baris : target.sumber;
  let bulan: number;
  let tahun: number;
  if (target.mode === "edit") {
    ({ bulan, tahun } = target.baris);
  } else {
    // Baris baru: default slip bulan depan.
    const [t, b] = hariIni.split("-").map(Number);
    bulan = b === 12 ? 1 : b + 1;
    tahun = b === 12 ? t + 1 : t;
  }
  return {
    bulan: String(bulan),
    tahun: String(tahun),
    gaji_pokok_harian: sumber ? String(sumber.gaji_pokok_harian) : "",
    uang_bensin_harian: sumber ? String(sumber.uang_bensin_harian) : "",
    uang_makan_harian: sumber ? String(sumber.uang_makan_harian) : "",
    tunjangan_tetap: sumber ? String(sumber.tunjangan_tetap) : "",
    dasar_upah_bpjs: sumber ? String(sumber.dasar_upah_bpjs) : "",
    jaminan: sumber ? String(sumber.jaminan) : "",
    biaya_transfer_non_bca: sumber ? String(sumber.biaya_transfer_non_bca) : "",
    persen_bpjs_tk: sumber ? persenKeTeks(sumber.persen_bpjs_tk) : "",
    persen_bpjs_kes: sumber ? persenKeTeks(sumber.persen_bpjs_kes) : "",
  };
}

function IsiForm({ target, hariIni, onSelesai }: { target: TargetForm; hariIni: string; onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputParameterGaji>(() => nilaiAwal(target, hariIni));
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function ubah<K extends keyof InputParameterGaji>(kunci: K, v: InputParameterGaji[K]) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaParameterGaji.safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = target.mode === "edit" ? await editParameterGaji(target.baris.id, nilai) : await tambahParameterGaji(nilai);
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
      onSelesai();
    });
  }

  const { bulan, tahun, ...nilaiGaji } = nilai;
  const bulanValid = /^(1[0-2]|[1-9])$/.test(bulan) && /^\d{4}$/.test(tahun);

  return (
    <form onSubmit={kirim} noValidate className="space-y-4">
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3">
          <Field id="bulan" label="Berlaku mulai slip bulan" wajib galat={galat.bulan}>
            <Select value={bulan} onValueChange={(v) => ubah("bulan", v)} disabled={sedangProses}>
              <SelectTrigger id="bulan" className="h-10! w-full" aria-invalid={galat.bulan ? true : undefined}>
                <SelectValue placeholder="Pilih bulan" />
              </SelectTrigger>
              <SelectContent>
                {NAMA_BULAN.map((nama, i) => (
                  <SelectItem key={nama} value={String(i + 1)}>
                    {nama}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="tahun" label="Tahun" wajib galat={galat.tahun}>
            <Input
              id="tahun"
              value={tahun}
              onChange={(e) => ubah("tahun", e.target.value.replace(/\D/g, "").slice(0, 4))}
              inputMode="numeric"
              aria-invalid={galat.tahun ? true : undefined}
              className="h-10"
              disabled={sedangProses}
            />
          </Field>
        </div>
        {bulanValid && (
          <p className="text-xs text-muted-foreground">
            {labelBerlakuSlip(Number(bulan), Number(tahun))}: dipakai slip bulan itu dan seterusnya sampai ada baris yang lebih baru.
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {FIELD_RUPIAH_GAJI.map((f) => (
          <Field key={f.kunci} id={f.kunci} label={f.label} wajib galat={galat[f.kunci]}>
            <InputRupiah id={f.kunci} nilai={nilai[f.kunci]} onUbah={(v) => ubah(f.kunci, v)} galat={galat[f.kunci]} disabled={sedangProses} />
          </Field>
        ))}
        {FIELD_PERSEN_GAJI.map((f) => (
          <Field key={f.kunci} id={f.kunci} label={f.label} wajib galat={galat[f.kunci]} bantuan="0–100, maksimal 2 desimal">
            <div className="relative">
              <Input
                id={f.kunci}
                value={nilai[f.kunci]}
                onChange={(e) => ubah(f.kunci, e.target.value.replace(/[^\d.,]/g, "").slice(0, 6))}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={galat[f.kunci] ? true : undefined}
                className="h-10 pr-8 tabular-nums"
                disabled={sedangProses}
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
          </Field>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Pratinjau slip</p>
        <PratinjauSlip idPrefix="form" nilai={nilaiGaji} />
      </div>

      <DialogFooter>
        <Button type="submit" disabled={sedangProses} className="h-10">
          {sedangProses && <Loader2 className="animate-spin" />}
          {target.mode === "edit" ? "Simpan perubahan" : "Simpan baris baru"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DialogParameterGaji({ target, onTutup, hariIni }: Props) {
  return (
    <Dialog open={!!target} onOpenChange={(b) => !b && onTutup()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {target?.mode === "edit" ? `Edit parameter: ${labelBerlakuSlip(target.baris.bulan, target.baris.tahun)}` : "Parameter gaji baru"}
          </DialogTitle>
          <DialogDescription>
            Perubahan disimpan sebagai baris baru agar slip lama tidak ikut berubah. Baris yang sudah dipakai slip tidak bisa diubah.
          </DialogDescription>
        </DialogHeader>
        {target && (
          <IsiForm
            key={target.mode === "edit" ? target.baris.id : `baru-${target.sumber?.id ?? ""}`}
            target={target}
            hariIni={hariIni}
            onSelesai={onTutup}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
