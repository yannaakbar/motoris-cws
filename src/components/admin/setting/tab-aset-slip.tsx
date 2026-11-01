"use client";

import { useRef, useState, useTransition } from "react";
import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { hapusAsetSlip, unggahAsetSlip } from "@/app/admin/setting/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LABEL_ASET, cekFileAset, type JenisAset } from "@/lib/validasi/slip";

export type AsetSlip = { jenis: JenisAset; path: string | null; url: string | null };

const KETERANGAN: Record<JenisAset, string> = {
  header: "Tampil di bagian atas slip (logo/kop). Disarankan lebar ± 4× tinggi.",
  footer: "Tampil di bagian bawah slip, di atas teks penutup.",
  ttd: "Tanda tangan pimpinan di kolom \"Disetujui oleh\". Latar transparan (PNG) paling rapi.",
};

function KartuAset({ aset }: { aset: AsetSlip }) {
  const input = useRef<HTMLInputElement>(null);
  const [sedangProses, mulai] = useTransition();
  const [aksi, setAksi] = useState<"unggah" | "hapus" | null>(null);

  function pilih(file: File | undefined) {
    if (!file) return;
    const salah = cekFileAset(file);
    if (salah) {
      toast.error(salah);
      if (input.current) input.current.value = "";
      return;
    }
    const data = new FormData();
    data.set("jenis", aset.jenis);
    data.set("file", file);
    setAksi("unggah");
    mulai(async () => {
      const hasil = await unggahAsetSlip(data);
      if (input.current) input.current.value = "";
      if (!hasil.ok) toast.error(hasil.pesan, { duration: 10000 });
      else toast.success(hasil.pesan);
    });
  }

  function hapus() {
    setAksi("hapus");
    mulai(async () => {
      const hasil = await hapusAsetSlip(aset.jenis);
      if (!hasil.ok) toast.error(hasil.pesan, { duration: 10000 });
      else toast.success(hasil.pesan);
    });
  }

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-base">{LABEL_ASET[aset.jenis]}</CardTitle>
        <CardDescription>{KETERANGAN[aset.jenis]}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4">
        <div className="flex h-28 items-center justify-center rounded-md border bg-muted/40 p-2">
          {aset.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL bucket private, tidak lewat next/image
            <img src={aset.url} alt={LABEL_ASET[aset.jenis]} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-sm text-muted-foreground">
              <ImageIcon className="size-6" />
              Belum ada gambar
            </span>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          aria-label={`Pilih ${LABEL_ASET[aset.jenis]}`}
          onChange={(e) => pilih(e.target.files?.[0])}
        />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={sedangProses}>
            {sedangProses && aksi === "unggah" ? <Loader2 className="animate-spin" /> : <Upload />}
            {aset.path ? "Ganti" : "Unggah"}
          </Button>
          {aset.path && (
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={hapus} disabled={sedangProses}>
              {sedangProses && aksi === "hapus" ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Hapus
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function TabAsetSlip({ aset }: { aset: AsetSlip[] }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Gambar dipakai di PDF slip gaji. PNG atau JPG, maksimal 1 MB. PDF yang sudah dibuat tidak berubah; tekan &quot;Buat ulang PDF&quot; di
        menu Slip Gaji bila perlu.
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {aset.map((a) => (
          <KartuAset key={`${a.jenis}-${a.path ?? ""}`} aset={a} />
        ))}
      </div>
    </div>
  );
}
