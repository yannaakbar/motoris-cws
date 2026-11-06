import "server-only";
import webpush, { WebPushError } from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KonfigurasiVapid } from "@/lib/notifikasi/konfigurasi";
import type { PayloadPush } from "@/lib/notifikasi/teks";

// Pengirim Web Push. Dipanggil HANYA dengan client service role (createAdminClient) dari
// Route Handler jadwal atau Server Action yang sudah memeriksa peran.

export type Langganan = {
  id: string;
  karyawan_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type HasilKirim = { berhasil: number; gagal: number; dihapus: number };

/** Langganan per karyawan. */
export async function ambilLangganan(admin: SupabaseClient, karyawanIds: string[]): Promise<Map<string, Langganan[]>> {
  const peta = new Map<string, Langganan[]>();
  if (karyawanIds.length === 0) return peta;
  const { data, error } = await admin
    .from("push_langganan")
    .select("id, karyawan_id, endpoint, p256dh, auth")
    .in("karyawan_id", karyawanIds)
    .returns<Langganan[]>();
  if (error) throw new Error(`Gagal membaca langganan push: ${error.message}`);
  for (const l of data ?? []) {
    const daftar = peta.get(l.karyawan_id) ?? [];
    daftar.push(l);
    peta.set(l.karyawan_id, daftar);
  }
  return peta;
}

/**
 * Kirim satu payload ke semua perangkat. Endpoint yang dibalas 404/410 (langganan kedaluwarsa
 * atau dicabut pengguna) dihapus; perangkat yang berhasil dicatat terakhir_berhasil.
 */
export async function kirimKePerangkat(
  admin: SupabaseClient,
  perangkat: Langganan[],
  payload: PayloadPush,
  vapid: KonfigurasiVapid,
  ttlDetik: number,
): Promise<HasilKirim> {
  const hasil: HasilKirim = { berhasil: 0, gagal: 0, dihapus: 0 };
  const berhasil: string[] = [];
  const kedaluwarsa: string[] = [];
  const isi = JSON.stringify(payload);

  await Promise.all(
    perangkat.map(async (p) => {
      try {
        await webpush.sendNotification({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, isi, {
          vapidDetails: { subject: vapid.subjek, publicKey: vapid.publik, privateKey: vapid.privat },
          TTL: ttlDetik,
          urgency: "high",
          timeout: 10_000,
        });
        berhasil.push(p.id);
      } catch (e) {
        const status = e instanceof WebPushError ? e.statusCode : undefined;
        if (status === 404 || status === 410) {
          kedaluwarsa.push(p.id);
        } else {
          // Endpoint tidak dicatat di log (berisi token perangkat).
          console.error("[notifikasi] kirim gagal", { langganan_id: p.id, status: status ?? "tanpa_status" });
        }
      }
    }),
  );

  hasil.berhasil = berhasil.length;
  hasil.gagal = perangkat.length - berhasil.length;
  hasil.dihapus = kedaluwarsa.length;

  if (kedaluwarsa.length) {
    const { error } = await admin.from("push_langganan").delete().in("id", kedaluwarsa);
    if (error) console.error("[notifikasi] hapus langganan kedaluwarsa gagal", { message: error.message });
  }
  if (berhasil.length) {
    const { error } = await admin
      .from("push_langganan")
      .update({ terakhir_berhasil: new Date().toISOString() })
      .in("id", berhasil);
    if (error) console.error("[notifikasi] catat terakhir_berhasil gagal", { message: error.message });
  }
  return hasil;
}
