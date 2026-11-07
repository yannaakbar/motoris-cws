"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Power, PowerOff } from "lucide-react";
import { toast } from "sonner";
import { aktifkanOutlet, nonaktifkanOutlet } from "@/app/admin/outlet/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { skemaAlasanNonaktif, type DetailOutlet } from "@/lib/validasi/outlet";
import { BadgeStatusOutlet } from "./badge-status-outlet";

const fmtWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

/** Status + Nonaktifkan (alasan wajib) / Aktifkan kembali. Outlet tidak pernah dihapus permanen. */
export function StatusOutlet({ outlet }: { outlet: DetailOutlet }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [alasan, setAlasan] = useState("");
  const [galat, setGalat] = useState<string | undefined>();
  const [sedang, mulai] = useTransition();

  function nonaktifkan() {
    const cek = skemaAlasanNonaktif.safeParse(alasan);
    if (!cek.success) {
      setGalat(cek.error.issues[0].message);
      return;
    }
    mulai(async () => {
      const h = await nonaktifkanOutlet(outlet.id, alasan);
      if (!h.ok) {
        setGalat(h.galat?.alasan ?? h.pesan);
        return;
      }
      toast.success(h.pesan);
      setBuka(false);
      setAlasan("");
      router.refresh();
    });
  }

  function aktifkan() {
    mulai(async () => {
      const h = await aktifkanOutlet(outlet.id);
      if (!h.ok) toast.error(h.pesan);
      else {
        toast.success(h.pesan);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Status:</span>
        <BadgeStatusOutlet status={outlet.status} />
      </div>
      {outlet.status === "nonaktif" && (
        <p className="text-sm text-muted-foreground">
          Dinonaktifkan {outlet.dinonaktifkan_pada ? fmtWaktu.format(new Date(outlet.dinonaktifkan_pada)) : ""}
          {outlet.alasan_nonaktif ? ` — ${outlet.alasan_nonaktif}` : ""}
        </p>
      )}
      {outlet.status === "aktif" ? (
        <Button type="button" variant="outline" className="h-11 w-full text-destructive" onClick={() => setBuka(true)}>
          <PowerOff /> Nonaktifkan outlet
        </Button>
      ) : (
        <Button type="button" variant="outline" className="h-11 w-full" onClick={aktifkan} disabled={sedang}>
          {sedang ? <Loader2 className="animate-spin" /> : <Power />} Aktifkan kembali
        </Button>
      )}

      <Dialog open={buka} onOpenChange={(b) => !sedang && setBuka(b)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nonaktifkan outlet?</DialogTitle>
            <DialogDescription>
              {outlet.nama_outlet} tidak dihapus: data dan riwayat cek tetap tersimpan, dan outlet bisa diaktifkan kembali.
            </DialogDescription>
          </DialogHeader>
          <Field id="alasan" label="Alasan" wajib galat={galat}>
            <Textarea
              id="alasan"
              value={alasan}
              onChange={(e) => {
                setAlasan(e.target.value);
                setGalat(undefined);
              }}
              rows={3}
              maxLength={300}
              placeholder="mis. Toko tutup permanen"
              aria-invalid={galat ? true : undefined}
              disabled={sedang}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11" onClick={() => setBuka(false)} disabled={sedang}>
              Batal
            </Button>
            <Button type="button" variant="destructive" className="h-11" onClick={nonaktifkan} disabled={sedang}>
              {sedang && <Loader2 className="animate-spin" />} Nonaktifkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
