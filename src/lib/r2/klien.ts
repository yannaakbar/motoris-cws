import "server-only";
import { S3Client } from "@aws-sdk/client-s3";

// Cloudflare R2 (S3-compatible), bucket private. Kunci hanya di env server (tanpa NEXT_PUBLIC_).
// Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET. Bila belum lengkap,
// fitur foto outlet menampilkan "Penyimpanan foto belum diatur" (aplikasi lain tetap jalan).

export type KonfigR2 = { klien: S3Client; bucket: string };

let simpanan: KonfigR2 | null | undefined;

export function konfigR2(): KonfigR2 | null {
  if (simpanan !== undefined) return simpanan;
  const akun = process.env.R2_ACCOUNT_ID?.trim();
  const kunci = process.env.R2_ACCESS_KEY_ID?.trim();
  const rahasia = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  if (!akun || !kunci || !rahasia || !bucket) {
    simpanan = null;
    return null;
  }
  simpanan = {
    bucket,
    klien: new S3Client({
      region: "auto",
      endpoint: `https://${akun}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: kunci, secretAccessKey: rahasia },
      // Tanpa checksum otomatis: presigned PUT dari browser tidak mengirim header x-amz-checksum-*.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
  return simpanan;
}

export function r2Siap(): boolean {
  return konfigR2() !== null;
}
