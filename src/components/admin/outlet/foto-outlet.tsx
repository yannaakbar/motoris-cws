"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImageOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { batalkanUnggahFoto, mintaUrlUnggahFoto, simpanFotoOutlet } from "@/app/admin/outlet/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { kompresFoto, unggahDenganProgres } from "@/lib/foto/kompres";
import { BATAS_UKURAN_FOTO } from "@/lib/validasi/outlet";

type Tahap = "diam" | "kompres" | "unggah" | "simpan";

const LABEL_TAHAP: Record<Tahap, string> = {
  diam: "",
  kompres: "Mengompres foto…",
  unggah: "Mengunggah…",
  simpan: "Menyimpan…",
};

/**
 * Foto outlet: kamera HP → kompres (≤1280 px, EXIF dibuang) → presigned PUT langsung ke R2
 * (XMLHttpRequest agar ada progres) → simpan_foto_outlet. Foto lama dihapus server setelah tersimpan.
 */
export function FotoOutlet({
  outletId,
  urlFoto,
  r2Siap,
}: {
  outletId: string;
  /** Presigned GET (10 menit) atau null bila belum ada foto */
  urlFoto: string | null;
  r2Siap: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [tahap, setTahap] = useState<Tahap>("diam");
  const [progres, setProgres] = useState(0);
  const [pratinjau, setPratinjau] = useState<string | null>(null);
  const [gagalMuat, setGagalMuat] = useState(false);
  const sibuk = tahap !== "diam";

  async function proses(file: File) {
    let key: string | null = null;
    let terunggah = false;
    try {
      setTahap("kompres");
      const blob = await kompresFoto(file, BATAS_UKURAN_FOTO);

      const url = await mintaUrlUnggahFoto(outletId, blob.size);
      if (!url.ok) throw new Error(url.pesan);
      key = url.key;

      setTahap("unggah");
      setProgres(0);
      await unggahDenganProgres(url.url, blob, setProgres);
      terunggah = true;

      setTahap("simpan");
      const hasil = await simpanFotoOutlet(outletId, key);
      if (!hasil.ok) throw new Error(hasil.pesan); // objek baru sudah dihapus server
      setPratinjau(hasil.urlLihat ?? URL.createObjectURL(blob));
      setGagalMuat(false);
      toast.success(hasil.pesan);
      router.refresh();
    } catch (e) {
      // PUT gagal di tengah jalan: bersihkan objek yang mungkin sudah tertulis (best-effort).
      if (key && !terunggah) void batalkanUnggahFoto(outletId, key);
      toast.error((e as Error).message || "Foto gagal disimpan.");
    } finally {
      setTahap("diam");
      if (input.current) input.current.value = "";
    }
  }

  const tampil = pratinjau ?? urlFoto;

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border bg-muted">
        {tampil && !gagalMuat ? (
          // eslint-disable-next-line @next/next/no-img-element -- presigned URL R2 berumur pendek, tidak lewat next/image
          <img src={tampil} alt="Foto outlet" className="size-full object-cover" onError={() => setGagalMuat(true)} />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
            <ImageOff className="size-8" />
            {gagalMuat ? "Foto gagal dimuat. Muat ulang halaman." : "Belum ada foto outlet."}
          </div>
        )}
        {sibuk && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 p-6">
            <Loader2 className="size-6 animate-spin" />
            <p className="text-sm">{LABEL_TAHAP[tahap]}</p>
            {tahap === "unggah" && <Progress value={progres} className="w-full max-w-60" aria-label="Progres unggah" />}
          </div>
        )}
      </div>

      {r2Siap ? (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void proses(f);
            }}
          />
          <Button type="button" className="h-11 w-full" onClick={() => input.current?.click()} disabled={sibuk}>
            <Camera /> {tampil ? "Ganti Foto" : "Ambil Foto"}
          </Button>
        </>
      ) : (
        <Alert>
          <AlertDescription>Penyimpanan foto (Cloudflare R2) belum diatur, foto belum bisa diunggah.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
