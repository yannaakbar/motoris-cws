"use client";

import { useState, useTransition } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { pratinjauImport, simpanTarget } from "@/app/admin/target-kpi/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { bacaCsv } from "@/lib/csv";
import { formatPeriode } from "@/lib/format";
import type { BarisPeriode } from "@/lib/validasi/periode";
import { BARIS_MAKS, KODE_KPI, KOLOM_CSV, type BarisCsv, type BarisPratinjau, type KodeKpi } from "@/lib/validasi/target";
import { RingkasanPratinjau, TabelPratinjau } from "./tabel-pratinjau";

type Props = { buka: boolean; onTutup: () => void; periode: BarisPeriode };

const UKURAN_MAKS = 1024 * 1024;

// Teks CSV → baris mentah; galat header dilaporkan sebagai teks.
function susunBaris(teks: string): { baris: BarisCsv[] } | { pesan: string } {
  const sel = bacaCsv(teks);
  if (sel.length < 2) return { pesan: "File CSV kosong atau hanya berisi header." };
  const header = sel[0].map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const kurang = KOLOM_CSV.filter((k) => !header.includes(k));
  if (kurang.length) return { pesan: `Kolom wajib tidak ada: ${kurang.join(", ")}. Gunakan tombol Template CSV.` };
  if (sel.length - 1 > BARIS_MAKS) return { pesan: `Maksimal ${BARIS_MAKS} baris data per file.` };

  const posisi = (k: string) => header.indexOf(k);
  return {
    baris: sel.slice(1).map((s, i) => ({
      baris_ke: i + 2,
      id_karyawan: (s[posisi("id_karyawan")] ?? "").slice(0, 50),
      nilai: Object.fromEntries(KODE_KPI.map((k) => [k, (s[posisi(k)] ?? "").slice(0, 30)])) as Record<KodeKpi, string>,
    })),
  };
}

function IsiImport({ periode, onTutup }: Omit<Props, "buka">) {
  const [namaFile, setNamaFile] = useState<string | null>(null);
  const [baris, setBaris] = useState<BarisPratinjau[] | null>(null);
  const [alasan, setAlasan] = useState("");
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function pilihFile(file: File | undefined) {
    setBaris(null);
    setPesan(null);
    if (!file) return;
    setNamaFile(file.name);
    if (file.size > UKURAN_MAKS) {
      setPesan("Ukuran file maksimal 1 MB.");
      return;
    }
    mulai(async () => {
      const hasil = susunBaris(await file.text());
      if ("pesan" in hasil) {
        setPesan(hasil.pesan);
        return;
      }
      const pratinjau = await pratinjauImport({ periode_id: periode.id, baris: hasil.baris });
      if (!pratinjau.ok) {
        setPesan(pratinjau.pesan);
        return;
      }
      setBaris(pratinjau.baris);
    });
  }

  const dikirim = (baris ?? []).filter((b) => b.status === "baru" || b.status === "ubah");
  const jumlahGagal = (baris ?? []).filter((b) => b.status === "gagal").length;
  const perluAlasan = dikirim.some((b) => b.status === "ubah");

  function simpan() {
    if (perluAlasan && alasan.trim().length < 3) {
      setPesan("Isi alasan karena ada target lama yang ditimpa.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = await simpanTarget({
        periode_id: periode.id,
        baris: dikirim.map((b) => ({ karyawan_id: b.karyawan_id as string, ...b.nilai! })),
        alasan,
      });
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        return;
      }
      toast.success(hasil.pesan);
      onTutup();
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label
          htmlFor="file_csv"
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-dashed p-3 text-sm hover:bg-muted/50"
        >
          <FileUp className="size-5 text-muted-foreground" />
          <span>{namaFile ?? "Pilih file CSV…"}</span>
        </label>
        <Input
          id="file_csv"
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(e) => pilihFile(e.target.files?.[0])}
          disabled={sedangProses}
        />
        <p className="text-xs text-muted-foreground">
          Kolom: {KOLOM_CSV.join(", ")}. Dicocokkan lewat id_karyawan (bukan nama). Pemisah koma atau titik koma. Kolom kosong = 0, HK
          kosong = {periode.hk_target}.
        </p>
      </div>

      {sedangProses && !baris && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Membaca file…
        </p>
      )}

      {baris && (
        <>
          <RingkasanPratinjau baris={baris} />
          {jumlahGagal > 0 && (
            <Alert className="border-destructive">
              <AlertDescription>
                {jumlahGagal} baris gagal tidak akan disimpan. Perbaiki file lalu pilih ulang, atau simpan baris yang valid saja.
              </AlertDescription>
            </Alert>
          )}
          <TabelPratinjau baris={baris} denganNomor />
        </>
      )}

      {perluAlasan && (
        <Field id="alasan_import" label="Alasan menimpa target" wajib bantuan="Satu alasan untuk seluruh import ini; tercatat di audit log.">
          <Textarea
            id="alasan_import"
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            rows={2}
            maxLength={200}
            placeholder="mis. Revisi target dari SPV"
            disabled={sedangProses}
          />
        </Field>
      )}
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" className="h-10" onClick={onTutup} disabled={sedangProses}>
          Batal
        </Button>
        <Button className="h-10" onClick={simpan} disabled={sedangProses || !dikirim.length}>
          {sedangProses && baris && <Loader2 className="animate-spin" />}
          Simpan {dikirim.length} target
        </Button>
      </DialogFooter>
    </div>
  );
}

export function DialogImportTarget({ buka, onTutup, periode }: Props) {
  return (
    <Dialog open={buka} onOpenChange={(b) => !b && onTutup()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import target {formatPeriode(periode.bulan, periode.tahun)}</DialogTitle>
          <DialogDescription>Pratinjau tampil sebelum disimpan; baris yang sama dengan target sekarang dilewati.</DialogDescription>
        </DialogHeader>
        {buka && <IsiImport periode={periode} onTutup={onTutup} />}
      </DialogContent>
    </Dialog>
  );
}
