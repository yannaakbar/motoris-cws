import "server-only";

// Env notifikasi sengaja opsional: aplikasi tetap jalan (dan build lulus) sebelum VAPID diisi;
// pengiriman ditolak dengan pesan jelas. Lihat docs/operasional.md bagian Notifikasi.

export type KonfigurasiVapid = { publik: string; privat: string; subjek: string };

export function konfigurasiVapid(): KonfigurasiVapid | null {
  const publik = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privat = process.env.VAPID_PRIVATE_KEY?.trim();
  const subjek = process.env.VAPID_SUBJECT?.trim();
  if (!publik || !privat || !subjek) return null;
  if (!/^(mailto:|https:\/\/)/.test(subjek)) return null;
  return { publik, privat, subjek };
}

/** Rahasia pemanggil jadwal (pg_cron). Minimal 32 karakter; null = belum diisi. */
export function rahasiaCron(): string | null {
  const nilai = process.env.CRON_SECRET?.trim();
  return nilai && nilai.length >= 32 ? nilai : null;
}
