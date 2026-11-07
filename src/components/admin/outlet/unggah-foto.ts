"use client";

import { batalkanUnggahFoto, mintaUrlUnggahFoto } from "@/app/admin/outlet/actions";
import { kompresFoto, unggahDenganProgres } from "@/lib/foto/kompres";
import { BATAS_UKURAN_FOTO } from "@/lib/validasi/outlet";

export type TahapUnggah = "kompres" | "unggah";

/**
 * Foto outlet ke R2 (dipakai 4.14 & 4.15): kompres di HP (≤1280 px, EXIF dibuang) → presigned PUT
 * outlet/<outletId>/<uuid>.jpg → kembalikan key. Belum dicatat di database; pemanggil yang mencatat.
 * PUT gagal di tengah jalan → objek yang mungkin tertulis dibersihkan (best-effort).
 */
export async function unggahFotoOutlet(
  outletId: string,
  file: File,
  onTahap: (t: TahapUnggah) => void,
  onProgres: (persen: number) => void,
): Promise<{ key: string; blob: Blob }> {
  onTahap("kompres");
  const blob = await kompresFoto(file, BATAS_UKURAN_FOTO);
  const url = await mintaUrlUnggahFoto(outletId, blob.size);
  if (!url.ok) throw new Error(url.pesan);
  onTahap("unggah");
  onProgres(0);
  try {
    await unggahDenganProgres(url.url, blob, onProgres);
  } catch (e) {
    void batalkanUnggahFoto(outletId, url.key);
    throw e;
  }
  return { key: url.key, blob };
}
