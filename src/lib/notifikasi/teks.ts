import { NAMA_BULAN, formatBulat } from "@/lib/format";
import { INFO_KPI, type KodeKpi } from "@/lib/validasi/target";

// Teks notifikasi (keputusan No. 31). Murni tanpa akses server agar mudah diuji.

export const JENIS_NOTIFIKASI = ["bon_siap", "pengingat_rekap", "info_kpi"] as const;
export type JenisNotifikasi = (typeof JENIS_NOTIFIKASI)[number];

export const LABEL_JENIS: Record<JenisNotifikasi, string> = {
  bon_siap: "Bon siap",
  pengingat_rekap: "Pengingat rekap",
  info_kpi: "Informasi KPI",
};

/** Isi pesan push yang dibaca service worker (public/sw.js). */
export type PayloadPush = {
  judul: string;
  isi: string;
  url: string;
  /** Notifikasi dengan tag sama menggantikan yang lama di HP. */
  tag: string;
};

export const PAYLOAD_BON_SIAP: PayloadPush = {
  judul: "Bon stok hari ini sudah siap",
  isi: "Cek stok sebelum berangkat.",
  url: "/motoris/stok",
  tag: "bon_siap",
};

export const PAYLOAD_PENGINGAT_REKAP: PayloadPush = {
  judul: "Jangan lupa isi rekapan harian",
  isi: "Rekap hari ini belum masuk.",
  url: "/motoris/rekap",
  tag: "pengingat_rekap",
};

/** Satu elemen `kurang` dari public._ringkasan_kpi_notifikasi. */
export type KpiKurang = {
  kpi: KodeKpi;
  realisasi: number;
  target: number;
  kebutuhan_per_hari: number | null;
  persen: number | null;
  badge: string;
};

/** Satu baris public._ringkasan_kpi_notifikasi. */
export type RingkasanKpi = {
  karyawan_id: string;
  nama: string;
  periode_id: string;
  bulan: number;
  tahun: number;
  hari_ke: number;
  hk_target: number;
  kurang: KpiKurang[];
  jumlah_aman: number;
};

function teksKurang(k: KpiKurang): string {
  const label = INFO_KPI[k.kpi]?.label ?? k.kpi;
  if (k.kpi === "hk") return "HK tidak terkejar";
  const butuh = k.kebutuhan_per_hari != null && k.kebutuhan_per_hari > 0 ? ` (butuh ${formatBulat(k.kebutuhan_per_hari)}/hari)` : "";
  return `${label} ${formatBulat(k.realisasi)}/${formatBulat(k.target)}${butuh}`;
}

/**
 * Contoh:
 *   judul "KPI November · hari ke-12 dari 20"
 *   isi   "⚠ Kopi 18/30 (butuh 2/hari) · Call 38/40 (butuh 41/hari) · ✅ 4 KPI lain aman"
 *   semua aman → "✅ Semua KPI aman"
 */
export function payloadInfoKpi(r: RingkasanKpi): PayloadPush {
  const bulan = NAMA_BULAN[r.bulan - 1] ?? String(r.bulan);
  const judul = `KPI ${bulan} · hari ke-${r.hari_ke} dari ${r.hk_target}`;
  let isi: string;
  if (r.kurang.length === 0) {
    isi = "✅ Semua KPI aman";
  } else {
    isi = `⚠ ${r.kurang.map(teksKurang).join(" · ")}`;
    if (r.jumlah_aman > 0) isi += ` · ✅ ${r.jumlah_aman} KPI lain aman`;
  }
  return { judul, isi, url: "/motoris/kpi", tag: "info_kpi" };
}

export const PAYLOAD_UJI: PayloadPush = {
  judul: "Notifikasi uji",
  isi: "Notifikasi Motoris CWS berfungsi di perangkat ini.",
  url: "/motoris",
  tag: "uji",
};
