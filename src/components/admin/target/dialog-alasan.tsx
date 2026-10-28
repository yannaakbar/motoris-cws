"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { skemaAlasan } from "@/lib/validasi/target";

type Props = {
  buka: boolean;
  judul: string;
  deskripsi: React.ReactNode;
  tombol: string;
  destruktif?: boolean;
  /** Mengembalikan pesan galat, atau null bila berhasil (dialog ditutup pemanggil). */
  onKirim: (alasan: string) => Promise<string | null>;
  onTutup: () => void;
};

function IsiAlasan({ deskripsi, tombol, destruktif, onKirim, onTutup }: Omit<Props, "buka" | "judul">) {
  const [alasan, setAlasan] = useState("");
  const [galat, setGalat] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaAlasan.safeParse(alasan);
    if (!cek.success) {
      setGalat(cek.error.issues[0]?.message ?? "Alasan wajib diisi");
      return;
    }
    mulai(async () => {
      const hasil = await onKirim(cek.data);
      setPesan(hasil);
    });
  }

  return (
    <form onSubmit={kirim} noValidate className="space-y-4">
      <div className="text-sm text-muted-foreground">{deskripsi}</div>
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}
      <Field id="alasan" label="Alasan" wajib galat={galat ?? undefined} bantuan="Tercatat di audit log.">
        <Textarea
          id="alasan"
          value={alasan}
          onChange={(e) => {
            setAlasan(e.target.value);
            setGalat(null);
          }}
          placeholder="mis. Revisi target dari SPV"
          aria-invalid={galat ? true : undefined}
          rows={2}
          maxLength={200}
          disabled={sedangProses}
          autoFocus
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" className="h-10" onClick={onTutup} disabled={sedangProses}>
          Batal
        </Button>
        <Button type="submit" variant={destruktif ? "destructive" : "default"} className="h-10" disabled={sedangProses}>
          {sedangProses && <Loader2 className="animate-spin" />}
          {tombol}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DialogAlasan({ buka, judul, onTutup, ...lain }: Props) {
  return (
    <Dialog open={buka} onOpenChange={(b) => !b && onTutup()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{judul}</DialogTitle>
          <DialogDescription className="sr-only">Isi alasan perubahan</DialogDescription>
        </DialogHeader>
        {buka && <IsiAlasan {...lain} onTutup={onTutup} />}
      </DialogContent>
    </Dialog>
  );
}
