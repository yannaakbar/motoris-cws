"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { editPeriode, tambahPeriode } from "@/app/admin/periode-kpi/actions";
import { Centang, Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatPeriode, NAMA_BULAN } from "@/lib/format";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import {
  hitungHariKerja,
  LABEL_STATUS_PERIODE,
  rentangBulan,
  skemaPeriode,
  type BarisPeriode,
  type InputPeriode,
  type StatusPeriode,
} from "@/lib/validasi/periode";

type Props = {
  buka: boolean;
  onBukaBerubah: (buka: boolean) => void;
  /** null = tambah periode baru */
  periode: BarisPeriode | null;
  hariIni: string;
};

function nilaiAwal(p: BarisPeriode | null, hariIni: string): InputPeriode {
  if (p) {
    return {
      bulan: String(p.bulan),
      tahun: String(p.tahun),
      tgl_mulai: p.tgl_mulai,
      tgl_selesai: p.tgl_selesai,
      hk_manual: p.hk_target_manual,
      hk_target: String(p.hk_target),
      status: p.status,
    };
  }
  const [tahun, bulan] = hariIni.split("-").map(Number);
  const r = rentangBulan(bulan, tahun);
  return { bulan: String(bulan), tahun: String(tahun), tgl_mulai: r.mulai, tgl_selesai: r.selesai, hk_manual: false, hk_target: "", status: "nonaktif" };
}

function IsiForm({ periode, hariIni, onSelesai }: { periode: BarisPeriode | null; hariIni: string; onSelesai: () => void }) {
  const [nilai, setNilai] = useState<InputPeriode>(() => nilaiAwal(periode, hariIni));
  // Selama admin belum mengubah tanggal sendiri, tanggal mengikuti bulan kalender yang dipilih.
  const [tanggalManual, setTanggalManual] = useState(!!periode);
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();
  const modeEdit = !!periode;

  function ubah<K extends keyof InputPeriode>(kunci: K, v: InputPeriode[K]) {
    setNilai((n) => {
      const baru = { ...n, [kunci]: v };
      if ((kunci === "bulan" || kunci === "tahun") && !tanggalManual) {
        const b = Number(baru.bulan);
        const t = Number(baru.tahun);
        if (b >= 1 && b <= 12 && t >= 2020 && t <= 2100) {
          const r = rentangBulan(b, t);
          baru.tgl_mulai = r.mulai;
          baru.tgl_selesai = r.selesai;
        }
      }
      return baru;
    });
    if (kunci === "tgl_mulai" || kunci === "tgl_selesai") setTanggalManual(true);
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  const hkOtomatis = hitungHariKerja(nilai.tgl_mulai, nilai.tgl_selesai);

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaPeriode.safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = modeEdit ? await editPeriode(periode.id, nilai) : await tambahPeriode(nilai);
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

  const pilihanStatus: StatusPeriode[] = ["aktif", "nonaktif", "ditutup"];

  return (
    <form onSubmit={kirim} noValidate className="space-y-4">
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="bulan" label="Bulan" wajib galat={galat.bulan}>
          <Select value={nilai.bulan} onValueChange={(v) => ubah("bulan", v)} disabled={sedangProses}>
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
            value={nilai.tahun}
            onChange={(e) => ubah("tahun", e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            aria-invalid={galat.tahun ? true : undefined}
            className="h-10"
            disabled={sedangProses}
          />
        </Field>
        <Field id="tgl_mulai" label="Tanggal mulai" wajib galat={galat.tgl_mulai}>
          <Input
            id="tgl_mulai"
            type="date"
            value={nilai.tgl_mulai}
            onChange={(e) => ubah("tgl_mulai", e.target.value)}
            aria-invalid={galat.tgl_mulai ? true : undefined}
            className="h-10"
            disabled={sedangProses}
          />
        </Field>
        <Field id="tgl_selesai" label="Tanggal selesai" wajib galat={galat.tgl_selesai} bantuan="Boleh lintas bulan, mis. 1 Maret s/d 4 April.">
          <Input
            id="tgl_selesai"
            type="date"
            value={nilai.tgl_selesai}
            onChange={(e) => ubah("tgl_selesai", e.target.value)}
            aria-invalid={galat.tgl_selesai ? true : undefined}
            className="h-10"
            disabled={sedangProses}
          />
        </Field>
      </div>

      <div className="space-y-3 rounded-md bg-muted/50 p-3">
        <p className="text-sm">
          HK otomatis (Senin–Jumat): <span className="font-semibold tabular-nums">{hkOtomatis} hari</span>
        </p>
        <Centang
          id="hk_manual"
          label="Atur HK manual"
          keterangan="Untuk libur nasional atau cuti bersama. HK target tidak dihitung ulang saat tanggal diubah."
          dicentang={nilai.hk_manual}
          onUbah={(v) => {
            ubah("hk_manual", v);
            if (v && !nilai.hk_target) ubah("hk_target", String(hkOtomatis));
          }}
          disabled={sedangProses}
          className="bg-background"
        />
        {nilai.hk_manual && (
          <Field id="hk_target" label="HK target" wajib galat={galat.hk_target}>
            <Input
              id="hk_target"
              value={nilai.hk_target ?? ""}
              onChange={(e) => ubah("hk_target", e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              aria-invalid={galat.hk_target ? true : undefined}
              className="h-10 w-28 bg-background"
              disabled={sedangProses}
            />
          </Field>
        )}
      </div>

      {modeEdit ? (
        <Field
          id="status"
          label="Status"
          galat={galat.status}
          bantuan="Memilih Aktif otomatis menonaktifkan periode aktif lain. Ditutup = periode selesai (target tampil read-only)."
        >
          <Select value={nilai.status} onValueChange={(v) => ubah("status", v as StatusPeriode)} disabled={sedangProses}>
            <SelectTrigger id="status" className="h-10! w-full sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pilihanStatus.map((s) => (
                <SelectItem key={s} value={s}>
                  {LABEL_STATUS_PERIODE[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : (
        <Centang
          id="jadikan_aktif"
          label="Jadikan aktif"
          keterangan="Periode aktif saat ini otomatis dinonaktifkan. Bila tidak dicentang, periode disimpan nonaktif."
          dicentang={nilai.status === "aktif"}
          onUbah={(v) => ubah("status", v ? "aktif" : "nonaktif")}
          disabled={sedangProses}
        />
      )}

      <DialogFooter>
        <Button type="submit" disabled={sedangProses} className="h-10">
          {sedangProses && <Loader2 className="animate-spin" />}
          {modeEdit ? "Simpan perubahan" : "Tambah periode"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DialogFormPeriode({ buka, onBukaBerubah, periode, hariIni }: Props) {
  return (
    <Dialog open={buka} onOpenChange={onBukaBerubah}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{periode ? `Edit periode ${formatPeriode(periode.bulan, periode.tahun)}` : "Tambah periode"}</DialogTitle>
          <DialogDescription>Rentang tanggal tidak boleh bertumpuk dengan periode lain.</DialogDescription>
        </DialogHeader>
        {buka && <IsiForm key={periode?.id ?? "baru"} periode={periode} hariIni={hariIni} onSelesai={() => onBukaBerubah(false)} />}
      </DialogContent>
    </Dialog>
  );
}
