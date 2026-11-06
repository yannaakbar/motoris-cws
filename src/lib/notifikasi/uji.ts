import "server-only";
import { ambilLangganan, kirimKePerangkat } from "@/lib/notifikasi/kirim";
import { konfigurasiVapid } from "@/lib/notifikasi/konfigurasi";
import { PAYLOAD_UJI } from "@/lib/notifikasi/teks";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Notifikasi uji ke semua perangkat satu motoris (tombol admin di halaman Karyawan).
 * Tidak dicatat di notifikasi_terkirim dan tidak memeriksa notifikasi_aktif.
 * Pemanggil WAJIB sudah memeriksa peran admin.
 */
export async function kirimNotifikasiUji(karyawanId: string): Promise<{ ok: true; pesan: string } | { ok: false; pesan: string }> {
  const vapid = konfigurasiVapid();
  if (!vapid) return { ok: false, pesan: "Notifikasi belum dikonfigurasi (VAPID belum diisi)." };

  const admin = createAdminClient();
  const perangkat = (await ambilLangganan(admin, [karyawanId])).get(karyawanId) ?? [];
  if (perangkat.length === 0) {
    return { ok: false, pesan: "Motoris ini belum mengaktifkan notifikasi di perangkat mana pun." };
  }
  const hasil = await kirimKePerangkat(admin, perangkat, PAYLOAD_UJI, vapid, 3600);
  if (hasil.berhasil === 0) {
    return {
      ok: false,
      pesan: hasil.dihapus
        ? `Gagal: ${hasil.dihapus} langganan sudah tidak berlaku dan dihapus. Minta motoris menyalakan notifikasi lagi.`
        : "Gagal mengirim ke semua perangkat. Coba lagi nanti.",
    };
  }
  const catatan = hasil.gagal ? ` (${hasil.gagal} perangkat gagal${hasil.dihapus ? `, ${hasil.dihapus} langganan kedaluwarsa dihapus` : ""})` : "";
  return { ok: true, pesan: `Notifikasi uji terkirim ke ${hasil.berhasil} perangkat${catatan}.` };
}
