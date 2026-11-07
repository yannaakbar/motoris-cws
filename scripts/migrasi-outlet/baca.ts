// Membaca & memvalidasi data_outlet.csv (sheet "Maping Outlet"). Keputusan No. 36.
// Header dikenali dari nama kolom (lihat ../migrasi/csv.ts), bukan urutan.
import { randomUUID } from "node:crypto";
import { bacaSheet } from "../migrasi/csv.ts";

export const ALASAN_NONAKTIF_IMPOR = "Nonaktif di data lama (Maping Outlet)";
const BATAS = { latMin: -11, latMaks: 6, lngMin: 95, lngMaks: 141 };
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KOLOM_WAJIB = ["zona", "sektor", "kode_outlet", "nama_outlet", "alamat_outlet", "latitude_longitude", "id", "status"];

export type OutletImpor = {
  baris: number;
  id: string;
  zona: string | null;
  sektor: string | null;
  kode_outlet: string | null;
  nama_outlet: string;
  alamat_outlet: string | null;
  lat: number | null;
  lng: number | null;
  status: "aktif" | "nonaktif";
  diubah_pada: string | null;
};

export type Catatan = { baris: number; kode: string; nama: string; nilai: string; ket?: string };

export type DataOutlet = {
  file: string;
  header: string[];
  dibaca: number;
  outlet: OutletImpor[];
  ditolak: (Catatan & { alasan: string })[];
  koordinatKosong: Catatan[];
  koordinatTidakValid: Catatan[];
  koordinatLuar: Catatan[];
  idBaru: (Catatan & { id_baru: string })[];
  waktuTidakValid: Catatan[];
  fotoLama: Catatan[];
  diubahOleh: Map<string, number>;
  statusTidakDikenal: Map<string, number>;
};

const kosongJadiNull = (s: string) => (s === "" ? null : s);

/** "lat, lng" (koma atau spasi). Hasil null = tidak bisa dibaca. */
export function pecahKoordinat(s: string): [number, number] | null {
  const bagian = s.split(/[,;\s]+/).filter(Boolean);
  if (bagian.length !== 2) return null;
  const angka = bagian.map((b) => (/^[-+]?\d+(\.\d+)?$/.test(b) ? Number(b) : NaN));
  return angka.every(Number.isFinite) ? [angka[0], angka[1]] : null;
}

export function dalamIndonesia(lat: number, lng: number): boolean {
  return lat >= BATAS.latMin && lat <= BATAS.latMaks && lng >= BATAS.lngMin && lng <= BATAS.lngMaks;
}

/** active/aktif → aktif; nonaktif/inactive/non active → nonaktif; kosong → aktif. */
function petaStatus(s: string): "aktif" | "nonaktif" | null {
  const n = s.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (n === "" || n === "active" || n === "aktif") return "aktif";
  if (["nonaktif", "inactive", "nonactive", "tidakaktif"].includes(n)) return "nonaktif";
  return null;
}

/** ISO 8601, atau d/m/yyyy [hh:mm[:ss]] dianggap WIB. Hasil ISO string atau null. */
export function bacaWaktu(s: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  const [, d, b, t, j = "0", mn = "0", dt = "0"] = m;
  const iso = `${t}-${b.padStart(2, "0")}-${d.padStart(2, "0")}T${j.padStart(2, "0")}:${mn}:${dt.padStart(2, "0")}+07:00`;
  const w = new Date(iso);
  return Number.isNaN(w.getTime()) ? null : w.toISOString();
}

export function bacaOutlet(dir: string): DataOutlet {
  const sheet = bacaSheet(dir, "data_outlet", KOLOM_WAJIB);
  const hasil: DataOutlet = {
    file: sheet.file, header: sheet.header, dibaca: sheet.baris.length, outlet: [], ditolak: [],
    koordinatKosong: [], koordinatTidakValid: [], koordinatLuar: [], idBaru: [], waktuTidakValid: [], fotoLama: [],
    diubahOleh: new Map(), statusTidakDikenal: new Map(),
  };
  const kodeDipakai = new Map<string, number>();
  const idDipakai = new Map<string, number>();

  for (const r of sheet.baris) {
    const nama = r.ambil("nama_outlet");
    const kode = r.ambil("kode_outlet");
    const dasar = { baris: r.baris, kode, nama };
    const tolak = (alasan: string, nilai = "") => hasil.ditolak.push({ ...dasar, nilai, alasan });

    if (nama === "") { tolak("Nama outlet kosong"); continue; }

    const status = petaStatus(r.ambil("status"));
    if (!status) {
      const s = r.ambil("status");
      hasil.statusTidakDikenal.set(s, (hasil.statusTidakDikenal.get(s) ?? 0) + 1);
      tolak("Status tidak dikenal", s);
      continue;
    }

    if (kode !== "") {
      const k = kode.toUpperCase();
      const sebelum = kodeDipakai.get(k);
      if (sebelum !== undefined) { tolak(`Kode outlet ganda (sudah dipakai baris ${sebelum})`, kode); continue; }
    }

    let id = r.ambil("id").toLowerCase();
    if (!POLA_UUID.test(id) || idDipakai.has(id)) {
      const ket = id === "" ? "kosong" : POLA_UUID.test(id) ? `ganda dengan baris ${idDipakai.get(id)}` : "bukan uuid";
      const lama = r.ambil("id");
      id = randomUUID();
      hasil.idBaru.push({ ...dasar, nilai: lama, ket, id_baru: id });
    }

    let lat: number | null = null;
    let lng: number | null = null;
    const ll = r.ambil("latitude_longitude");
    if (ll === "") {
      hasil.koordinatKosong.push({ ...dasar, nilai: "" });
    } else {
      const p = pecahKoordinat(ll);
      if (!p) hasil.koordinatTidakValid.push({ ...dasar, nilai: ll });
      else if (!dalamIndonesia(p[0], p[1])) {
        const tertukar = dalamIndonesia(p[1], p[0]);
        hasil.koordinatLuar.push({ ...dasar, nilai: ll, ket: tertukar ? "kemungkinan lat/lng tertukar" : undefined });
      } else [lat, lng] = p;
    }

    const waktuMentah = r.ambil("updated_at");
    let diubah_pada: string | null = null;
    if (waktuMentah !== "") {
      diubah_pada = bacaWaktu(waktuMentah);
      if (!diubah_pada) hasil.waktuTidakValid.push({ ...dasar, nilai: waktuMentah });
    }

    const foto = [r.ambil("foto_url"), r.ambil("foto_file_id")].filter(Boolean).join(" | ");
    if (foto) hasil.fotoLama.push({ ...dasar, nilai: foto });

    const oleh = r.ambil("updated_by");
    if (oleh) hasil.diubahOleh.set(oleh, (hasil.diubahOleh.get(oleh) ?? 0) + 1);

    if (kode !== "") kodeDipakai.set(kode.toUpperCase(), r.baris);
    idDipakai.set(id, r.baris);
    hasil.outlet.push({
      baris: r.baris, id,
      zona: kosongJadiNull(r.ambil("zona")),
      sektor: kosongJadiNull(r.ambil("sektor")),
      kode_outlet: kosongJadiNull(kode),
      nama_outlet: nama,
      alamat_outlet: kosongJadiNull(r.ambil("alamat_outlet")),
      lat, lng, status, diubah_pada,
    });
  }
  return hasil;
}
