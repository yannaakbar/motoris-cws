"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { editKaryawan, tambahKaryawan, type HasilAksiKaryawan } from "@/app/admin/karyawan/actions";
import { PESAN_GAGAL_TERHUBUNG } from "@/lib/auth/konstanta";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  DAFTAR_BANK,
  DSO_BAWAAN,
  JABATAN_BAWAAN,
  LABEL_BANK,
  skemaKaryawan,
  type BarisKaryawan,
  type InputKaryawan,
} from "@/lib/validasi/karyawan";
import type { InfoPassword } from "./dialog-password";

type Props = {
  buka: boolean;
  onBukaBerubah: (buka: boolean) => void;
  /** null = tambah karyawan baru */
  karyawan: BarisKaryawan | null;
  saranId: string;
  onPassword: (info: InfoPassword) => void;
};

function nilaiAwal(k: BarisKaryawan | null, saranId: string): InputKaryawan {
  return {
    id_karyawan: k?.id_karyawan ?? saranId,
    nama: k?.nama ?? "",
    email: k?.email ?? "",
    dso: k ? (k.dso ?? "") : DSO_BAWAAN,
    jabatan: k ? (k.jabatan ?? "") : JABATAN_BAWAAN,
    no_hp: k?.no_hp ?? "",
    tanggal_masuk: k?.tanggal_masuk ?? "",
    bank: k?.bank ?? "",
    no_rek: k?.no_rek ?? "",
  };
}

function Field({
  id,
  label,
  galat,
  wajib,
  className,
  children,
}: {
  id: string;
  label: string;
  galat?: string;
  wajib?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className ? `space-y-1.5 ${className}` : "space-y-1.5"}>
      <Label htmlFor={id}>
        {label}
        {wajib && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {galat && (
        <p id={`${id}-galat`} className="text-xs text-destructive">
          {galat}
        </p>
      )}
    </div>
  );
}

// Isi form dipasang ulang (key) setiap dialog dibuka agar nilai awal selalu segar.
function IsiForm({ karyawan, saranId, onSelesai, onPassword }: Omit<Props, "buka" | "onBukaBerubah"> & { onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputKaryawan>(() => nilaiAwal(karyawan, saranId));
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();
  const modeEdit = !!karyawan;

  function ubah<K extends keyof InputKaryawan>(kunci: K, v: InputKaryawan[K]) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaKaryawan.safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      let hasil: HasilAksiKaryawan;
      try {
        hasil = modeEdit ? await editKaryawan(karyawan.id, nilai) : await tambahKaryawan(nilai);
      } catch {
        hasil = { ok: false, pesan: PESAN_GAGAL_TERHUBUNG };
      }
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
      onSelesai();
      if (hasil.passwordSementara) {
        onPassword({ nama: cek.data.nama, email: cek.data.email, password: hasil.passwordSementara });
      }
    });
  }

  const input = (kunci: keyof InputKaryawan, props: React.ComponentProps<typeof Input> = {}) => (
    <Input
      id={kunci}
      value={(nilai[kunci] as string | undefined) ?? ""}
      onChange={(e) => ubah(kunci, e.target.value)}
      aria-invalid={galat[kunci] ? true : undefined}
      aria-describedby={galat[kunci] ? `${kunci}-galat` : undefined}
      className="h-10"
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
        <Field id="id_karyawan" label="ID karyawan" wajib galat={galat.id_karyawan}>
          {input("id_karyawan", { autoCapitalize: "characters", className: "h-10 uppercase" })}
          {!modeEdit && (
            <p className="text-xs text-muted-foreground">Saran nomor berikutnya: {saranId}</p>
          )}
        </Field>
        <Field id="nama" label="Nama" wajib galat={galat.nama}>
          {input("nama", { autoComplete: "off" })}
        </Field>
        <Field id="email" label="Email (untuk login)" wajib galat={galat.email} className="sm:col-span-2">
          {input("email", { type: "email", inputMode: "email", autoComplete: "off" })}
        </Field>
        <Field id="dso" label="DSO" galat={galat.dso}>
          {input("dso")}
        </Field>
        <Field id="jabatan" label="Jabatan" galat={galat.jabatan}>
          {input("jabatan")}
        </Field>
        <Field id="no_hp" label="No HP" galat={galat.no_hp}>
          {input("no_hp", { type: "tel", inputMode: "tel" })}
        </Field>
        <Field id="tanggal_masuk" label="Tanggal masuk" galat={galat.tanggal_masuk}>
          {input("tanggal_masuk", { type: "date" })}
        </Field>
        <Field id="bank" label="Bank" galat={galat.bank}>
          <Select
            // Selalu string ("" = belum dipilih → placeholder) agar Select tetap controlled.
            value={nilai.bank ?? ""}
            onValueChange={(v) => ubah("bank", v as InputKaryawan["bank"])}
            disabled={sedangProses}
          >
            <SelectTrigger id="bank" className="h-10! w-full" aria-invalid={galat.bank ? true : undefined}>
              <SelectValue placeholder="Pilih bank" />
            </SelectTrigger>
            <SelectContent>
              {DAFTAR_BANK.map((b) => (
                <SelectItem key={b} value={b}>
                  {LABEL_BANK[b]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="no_rek" label="No rekening" galat={galat.no_rek}>
          {input("no_rek", { inputMode: "numeric" })}
        </Field>
      </div>
      {!modeEdit && (
        <p className="text-xs text-muted-foreground">
          Akun login dibuat otomatis dengan password sementara yang ditampilkan sekali setelah disimpan.
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={sedangProses} className="h-10">
          {sedangProses && <Loader2 className="animate-spin" />}
          {modeEdit ? "Simpan perubahan" : "Tambah karyawan"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DialogFormKaryawan({ buka, onBukaBerubah, karyawan, saranId, onPassword }: Props) {
  return (
    <Dialog open={buka} onOpenChange={onBukaBerubah}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{karyawan ? "Edit karyawan" : "Tambah karyawan"}</DialogTitle>
          <DialogDescription>
            {karyawan ? `Ubah data ${karyawan.nama}.` : "Isi data karyawan motoris baru."}
          </DialogDescription>
        </DialogHeader>
        {buka && (
          <IsiForm
            key={karyawan?.id ?? "baru"}
            karyawan={karyawan}
            saranId={saranId}
            onPassword={onPassword}
            onSelesai={() => onBukaBerubah(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
