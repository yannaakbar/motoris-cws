import "server-only";
import { hariIniJakarta } from "@/lib/format";
import { ambilLangganan, kirimKePerangkat } from "@/lib/notifikasi/kirim";
import { konfigurasiVapid } from "@/lib/notifikasi/konfigurasi";
import {
  PAYLOAD_BON_SIAP,
  PAYLOAD_PENGINGAT_REKAP,
  payloadInfoKpi,
  type JenisNotifikasi,
  type PayloadPush,
  type RingkasanKpi,
} from "@/lib/notifikasi/teks";
import { createAdminClient } from "@/lib/supabase/admin";

// Notifikasi terjadwal (keputusan No. 31). Penerima dihitung fungsi internal Postgres 0028
// (hanya service_role). Anti-dobel: klaim notifikasi_terkirim SEBELUM mengirim; tidak terklaim
// = sudah dikirim proses lain → lewati; semua perangkat gagal → klaim dilepas.

export class GalatKonfigurasiNotifikasi extends Error {}

export type RingkasanJalan = {
  jenis: JenisNotifikasi;
  tanggal: string;
  penerima: number;
  terkirim: number;
  sudah_dikirim: number;
  tanpa_perangkat: number;
  gagal: number;
};

// Notifikasi yang tertunda (HP mati) tidak berguna lagi setelah beberapa jam.
const TTL_DETIK: Record<JenisNotifikasi, number> = {
  bon_siap: 4 * 3600,
  info_kpi: 4 * 3600,
  pengingat_rekap: 3 * 3600,
};

type Penerima = { karyawan_id: string; payload: PayloadPush };

async function ambilPenerima(
  admin: ReturnType<typeof createAdminClient>,
  jenis: JenisNotifikasi,
  tanggal: string,
): Promise<Penerima[]> {
  if (jenis === "info_kpi") {
    const { data, error } = await admin.rpc("_ringkasan_kpi_notifikasi", { p_tanggal: tanggal });
    if (error) throw new Error(`Gagal menghitung ringkasan KPI: ${error.message}`);
    return ((data ?? []) as RingkasanKpi[]).map((r) => ({ karyawan_id: r.karyawan_id, payload: payloadInfoKpi(r) }));
  }
  const fungsi = jenis === "bon_siap" ? "_penerima_bon_siap" : "_penerima_pengingat_rekap";
  const payload = jenis === "bon_siap" ? PAYLOAD_BON_SIAP : PAYLOAD_PENGINGAT_REKAP;
  const { data, error } = await admin.rpc(fungsi, { p_tanggal: tanggal });
  if (error) throw new Error(`Gagal membaca penerima ${jenis}: ${error.message}`);
  return ((data ?? []) as { karyawan_id: string }[]).map((r) => ({ karyawan_id: r.karyawan_id, payload }));
}

/** Kirim satu jenis notifikasi untuk tanggal hari ini (WIB). */
export async function jalankanNotifikasi(jenis: JenisNotifikasi): Promise<RingkasanJalan> {
  const vapid = konfigurasiVapid();
  if (!vapid) throw new GalatKonfigurasiNotifikasi("VAPID belum diisi (NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT).");

  const tanggal = hariIniJakarta();
  const admin = createAdminClient();
  const penerima = await ambilPenerima(admin, jenis, tanggal);
  const langganan = await ambilLangganan(admin, penerima.map((p) => p.karyawan_id));

  const ringkasan: RingkasanJalan = {
    jenis,
    tanggal,
    penerima: penerima.length,
    terkirim: 0,
    sudah_dikirim: 0,
    tanpa_perangkat: 0,
    gagal: 0,
  };

  await Promise.all(
    penerima.map(async (p) => {
      const perangkat = langganan.get(p.karyawan_id) ?? [];
      if (perangkat.length === 0) {
        ringkasan.tanpa_perangkat++;
        return;
      }
      const klaim = { p_karyawan_id: p.karyawan_id, p_jenis: jenis, p_tanggal: tanggal };
      const { data: terklaim, error } = await admin.rpc("_catat_terkirim", klaim);
      if (error) {
        console.error("[notifikasi] klaim gagal", { jenis, karyawan_id: p.karyawan_id, message: error.message });
        ringkasan.gagal++;
        return;
      }
      if (!terklaim) {
        ringkasan.sudah_dikirim++;
        return;
      }
      let hasil;
      try {
        hasil = await kirimKePerangkat(admin, perangkat, p.payload, vapid, TTL_DETIK[jenis]);
      } catch (e) {
        console.error("[notifikasi] kirim gagal", { jenis, karyawan_id: p.karyawan_id, message: (e as Error).message });
        hasil = { berhasil: 0 };
      }
      if (hasil.berhasil > 0) {
        ringkasan.terkirim++;
        return;
      }
      ringkasan.gagal++;
      const { error: galatBatal } = await admin.rpc("_batal_terkirim", klaim);
      if (galatBatal) console.error("[notifikasi] lepas klaim gagal", { jenis, karyawan_id: p.karyawan_id, message: galatBatal.message });
    }),
  );

  return ringkasan;
}

const formatJamMenit = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" });

/** Menit sejak tengah malam WIB. */
function menitSekarangWib(): number {
  const [j, m] = formatJamMenit.format(new Date()).split(":").map(Number);
  return (j % 24) * 60 + m;
}

export const JAM_BON_SIAP_MENIT = 8 * 60 + 30;

/**
 * Susulan "Bon stok hari ini sudah siap" setelah admin generate bon (keputusan No. 31):
 * hanya bila tanggal bon = hari ini WIB dan sekarang ≥ 08.30 WIB. Sebelum 08.30 tidak mengirim
 * (jadwal 08.30 yang mengirim). Tidak pernah melempar galat: kegagalan hanya dicatat di log.
 */
export async function kirimSusulanBonSiap(tanggalBon: string): Promise<void> {
  try {
    if (tanggalBon !== hariIniJakarta()) return;
    if (menitSekarangWib() < JAM_BON_SIAP_MENIT) return;
    if (!konfigurasiVapid()) return;
    const hasil = await jalankanNotifikasi("bon_siap");
    console.info("[notifikasi] susulan bon siap", hasil);
  } catch (e) {
    console.error("[notifikasi] susulan bon siap gagal", { message: (e as Error).message });
  }
}
