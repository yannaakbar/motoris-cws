"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { paksaLogout, paksaLogoutSemua } from "@/app/admin/sesi-audit/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { skemaAlasanSesi, type BarisSesi } from "@/lib/validasi/sesi-audit";

export type TargetPaksa = { mode: "satu"; sesi: BarisSesi } | { mode: "semua"; jumlahMotoris: number; jumlahAdminLain: number };

/** Dialog alasan wajib untuk paksa logout satu pengguna atau semua motoris. */
export function DialogPaksaLogout({ target, onTutup }: { target: TargetPaksa | null; onTutup: () => void }) {
  const router = useRouter();
  const [alasan, setAlasan] = useState("");
  const [termasukAdmin, setTermasukAdmin] = useState(false);
  const [galat, setGalat] = useState<string | undefined>();
  const [sedang, mulai] = useTransition();

  function tutup() {
    if (sedang) return;
    setAlasan("");
    setTermasukAdmin(false);
    setGalat(undefined);
    onTutup();
  }

  function kirim() {
    if (!target) return;
    const cek = skemaAlasanSesi.safeParse(alasan);
    if (!cek.success) {
      setGalat(cek.error.issues[0].message);
      return;
    }
    mulai(async () => {
      const h =
        target.mode === "satu"
          ? await paksaLogout(target.sesi.user_id, cek.data)
          : await paksaLogoutSemua(cek.data, termasukAdmin);
      if (!h.ok) {
        setGalat(h.pesan);
        return;
      }
      toast.success(h.pesan);
      setAlasan("");
      setTermasukAdmin(false);
      setGalat(undefined);
      onTutup();
      router.refresh();
    });
  }

  const judul = target?.mode === "satu" ? `Paksa logout ${target.sesi.nama}?` : "Paksa logout semua motoris?";
  const deskripsi =
    target?.mode === "satu"
      ? `${target.sesi.nama} langsung keluar dari aplikasi di semua perangkat dan harus login ulang.`
      : target
        ? `${target.jumlahMotoris} motoris dengan sesi aktif langsung keluar dan harus login ulang; token login lama motoris lain ikut dicabut. Anda tetap login.`
        : "";

  return (
    <Dialog open={!!target} onOpenChange={(b) => !b && tutup()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{judul}</DialogTitle>
          <DialogDescription>{deskripsi}</DialogDescription>
        </DialogHeader>
        <Field id="alasan-paksa" label="Alasan" wajib galat={galat}>
          <Textarea
            id="alasan-paksa"
            value={alasan}
            onChange={(e) => {
              setAlasan(e.target.value);
              setGalat(undefined);
            }}
            rows={3}
            maxLength={200}
            placeholder="mis. HP motoris hilang"
            aria-invalid={galat ? true : undefined}
            disabled={sedang}
          />
        </Field>
        {target?.mode === "semua" && target.jumlahAdminLain > 0 && (
          <div className="flex min-h-11 items-center gap-3">
            <Checkbox
              id="termasuk-admin"
              checked={termasukAdmin}
              onCheckedChange={(c) => setTermasukAdmin(c === true)}
              disabled={sedang}
            />
            <Label htmlFor="termasuk-admin" className="font-normal">
              Termasuk {target.jumlahAdminLain} admin lain
            </Label>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" className="h-11" onClick={tutup} disabled={sedang}>
            Batal
          </Button>
          <Button type="button" variant="destructive" className="h-11" onClick={kirim} disabled={sedang}>
            {sedang ? <Loader2 className="animate-spin" /> : <LogOut />} Paksa logout
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
