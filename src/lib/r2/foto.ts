import "server-only";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { konfigR2 } from "./klien";

const UMUR_UNGGAH_DETIK = 5 * 60;
const UMUR_LIHAT_DETIK = 10 * 60;

/**
 * Presigned PUT 5 menit. Content-Type dan Content-Length ikut ditandatangani:
 * browser harus mengirim image/jpeg dengan ukuran persis `ukuran` byte (R2 menolak bila beda).
 */
export async function buatUrlUnggah(key: string, ukuran: number): Promise<string | null> {
  const r2 = konfigR2();
  if (!r2) return null;
  const perintah = new PutObjectCommand({ Bucket: r2.bucket, Key: key, ContentType: "image/jpeg", ContentLength: ukuran });
  return getSignedUrl(r2.klien, perintah, {
    expiresIn: UMUR_UNGGAH_DETIK,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

/** Presigned GET 10 menit untuk menampilkan foto. */
export async function buatUrlLihat(key: string): Promise<string | null> {
  const r2 = konfigR2();
  if (!r2) return null;
  try {
    return await getSignedUrl(r2.klien, new GetObjectCommand({ Bucket: r2.bucket, Key: key }), { expiresIn: UMUR_LIHAT_DETIK });
  } catch (e) {
    console.error("[r2] gagal membuat URL lihat", { key, pesan: (e as Error).message });
    return null;
  }
}

/** Hapus objek (best-effort): gagal hanya dicatat di log server. */
export async function hapusObjek(key: string): Promise<boolean> {
  const r2 = konfigR2();
  if (!r2) return false;
  try {
    await r2.klien.send(new DeleteObjectCommand({ Bucket: r2.bucket, Key: key }));
    return true;
  } catch (e) {
    console.error("[r2] gagal menghapus objek", { key, pesan: (e as Error).message });
    return false;
  }
}
