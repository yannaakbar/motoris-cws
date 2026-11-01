// Baca & ubah setiap sheet menjadi record bertipe. Format tidak dikenali → GalatFormat (skrip berhenti).
import { bacaSheet, type Baris, type Sheet } from "./csv.ts";
import { bulan, bulat, GalatFormat, realisasi, rupiah, tahun, tanggal, type Lokasi } from "./format.ts";
import { SHEET } from "./config.ts";

export type StatusKpi = "lolos" | "gugur" | "target_tidak_ada";

export type KaryawanCsv = {
  baris: number; id_karyawan: string; nama: string; dso: string | null; jabatan: string | null;
  email: string | null; no_hp_asli: string; no_hp: string | null; tanggal_masuk: string | null;
  status: "aktif" | "nonaktif"; bank_asli: string; no_rek_asli: string; no_rek: string | null;
};
export type ProdukCsv = { baris: number; kode: string; nama: string; harga: number; kategori: string; aktif: boolean };
export type PeriodeCsv = { baris: number; bulan: number; tahun: number; tgl_mulai: string; tgl_selesai: string; status: string; hk: number };
export type Kpi = { ec_p1: number; ec_p2: number; ec_gdp: number; omset: number; call: number; kopi: number; hk: number };
export type TargetCsv = Kpi & { baris: number; id_karyawan: string; nama: string; bulan: number; tahun: number };
export type RealisasiCsv = Kpi & { baris: number; id_karyawan: string; nama: string; bulan: number; tahun: number; status: StatusKpi | null };
export type InsentifCsv = {
  baris: number; id_insentif: string; id_karyawan: string; nama: string; bulan: number; tahun: number;
  status: StatusKpi; ec_p1: number; ec_p2: number; ec_gdp: number; omset: number; total: number;
  sudah: boolean; real: { ec_p1: number; ec_p2: number; ec_gdp: number; omset: number } | null;
};
export type SlipCsv = {
  baris: number; id_slip: string; id_karyawan: string; id_insentif: string; nama: string; bulan: number; tahun: number;
  hk_target: number; hk_aktual: number; gaji: number; bensin: number; makan: number; tunjangan: number; insentif: number;
  sub_total: number; pph21: number; bpjs_tk: number; bpjs_kes: number; jaminan: number; biaya_tf: number;
  total_potongan: number; diterima: number;
};
export type ItemCsv = { kolom: string; ec: number; qty: number };
export type PenjualanCsv = {
  baris: number; tanggal: string; nama: string; call: number; ec_p1: number; ec_p2: number;
  item: ItemCsv[]; qty_sheet: number; nominal_sheet: number; tunai_gonusa: number; nplus: number;
};

export type DataSheet = {
  file: Record<keyof typeof SHEET, string>;
  header: Record<keyof typeof SHEET, string[]>;
  dibaca: Record<keyof typeof SHEET, number>;
  karyawan: KaryawanCsv[]; produk: ProdukCsv[]; periode: PeriodeCsv[]; target: TargetCsv[];
  realisasi: RealisasiCsv[]; insentif: InsentifCsv[]; slip: SlipCsv[]; penjualan: PenjualanCsv[];
  /** Kode kolom produk PENJUALAN (mis. DSP, KOPI) sesuai urutan header. */
  kolomProduk: string[];
};

const lok = (s: Sheet, b: Baris, kolom: string): Lokasi => ({ file: s.file, baris: b.baris, kolom });
const teks = (b: Baris, k: string) => b.ambil(k).replace(/\s+/g, " ").trim();
const opsional = (b: Baris, k: string) => teks(b, k) || null;

function statusKpi(s: Sheet, b: Baris, k: string): StatusKpi {
  const v = teks(b, k).toUpperCase();
  if (v === "LOLOS") return "lolos";
  if (v === "GUGUR") return "gugur";
  if (v === "DATA TIDAK DITEMUKAN" || v === "DATA TARGET TIDAK DITEMUKAN") return "target_tidak_ada";
  throw new GalatFormat(s.file, b.baris, k, `status KPI tidak dikenali ("${b.ambil(k)}")`);
}

function kpi(s: Sheet, b: Baris, f: (v: string, l: Lokasi) => number): Kpi {
  const n = (k: string) => f(b.ambil(k), lok(s, b, k));
  return { ec_p1: n("ec_p1"), ec_p2: n("ec_p2"), ec_gdp: n("ec_gdp"), omset: n("omset"), call: n("call"), kopi: n("kopi"), hk: bulat(b.ambil("hk"), lok(s, b, "hk")) };
}

/** No_HP: hanya digit, awalan 0 bila diawali 8 (angka 0 hilang karena sel berformat angka). */
export function normalHp(s: string): string | null {
  const d = s.replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("62")) return "0" + d.slice(2);
  return d.startsWith("8") ? "0" + d : d;
}

/** No_Rek: hanya digit, disimpan sebagai teks (angka 0 di depan tidak dibuang). */
export function normalRek(s: string): string | null {
  const d = s.replace(/\D/g, "");
  return d || null;
}

export function bacaSemua(dir: string): DataSheet {
  const sk = bacaSheet(dir, SHEET.karyawan, ["id", "nama", "departemen", "jabatan", "email", "no_hp", "tanggal_masuk", "status", "no_rek", "bank"]);
  const sp = bacaSheet(dir, SHEET.produk, ["kode", "nama_produk", "harga", "kategori", "isactive"]);
  const sj = bacaSheet(dir, SHEET.penjualan, ["tanggal", "nama_karyawan", "call", "ec_p1", "ec_p2", "qty", "total_nominal_rokok", "tunai_gonusa"]);
  const spr = bacaSheet(dir, SHEET.periode, ["id", "bulan", "tahun", "tgl_mulai", "tgl_selesai", "status", "hk_target_kpi"]);
  const kolomKpi = ["id_karyawan", "nama_karyawan", "bulan", "tahun", "ec_p1", "ec_p2", "ec_gdp", "omset", "call", "kopi", "hk"];
  const st = bacaSheet(dir, SHEET.target, kolomKpi);
  const sr = bacaSheet(dir, SHEET.realisasi, [...kolomKpi, "status_kpi"]);
  const si = bacaSheet(dir, SHEET.insentif, ["id_insentif", "id_karyawan", "nama_karyawan", "bulan", "tahun", "status_kpi",
    "insentif_ec_p1", "insentif_ec_p2", "insentif_ec_gdp", "insentif_ec_omset", "total_insentif", "status_bayar"]);
  const ss = bacaSheet(dir, SHEET.slip, ["id_slip", "id_karyawan", "id_insentif", "nama_karyawan", "bulan", "tahun", "hk_target",
    "hk_aktual", "gaji", "uang_bensin", "uang_makan", "tunj_tetap", "insentif", "sub_total", "pph_21", "bpjs_tk", "bpjs_kes",
    "jaminan", "biaya_tf", "total_potongan", "diterima"]);

  const karyawan = sk.baris.map((b): KaryawanCsv => {
    const st = teks(b, "status").toLowerCase().replace(/[\s_-]/g, "");
    if (st !== "aktif" && st !== "tidakaktif" && st !== "nonaktif") {
      throw new GalatFormat(sk.file, b.baris, "status", `status karyawan tidak dikenali ("${b.ambil("status")}")`);
    }
    const tm = teks(b, "tanggal_masuk");
    return {
      baris: b.baris, id_karyawan: teks(b, "id").toUpperCase(), nama: teks(b, "nama"),
      dso: opsional(b, "departemen"), jabatan: opsional(b, "jabatan"),
      email: opsional(b, "email")?.toLowerCase() ?? null,
      no_hp_asli: b.ambil("no_hp"), no_hp: normalHp(b.ambil("no_hp")),
      tanggal_masuk: tm ? tanggal(tm, lok(sk, b, "tanggal_masuk")) : null,
      status: st === "aktif" ? "aktif" : "nonaktif",
      bank_asli: teks(b, "bank"), no_rek_asli: b.ambil("no_rek"), no_rek: normalRek(b.ambil("no_rek")),
    };
  });

  const produk = sp.baris.map((b): ProdukCsv => {
    const aktif = teks(b, "isactive").toLowerCase();
    if (!["aktif", "tidak aktif", "nonaktif", "true", "false"].includes(aktif)) {
      throw new GalatFormat(sp.file, b.baris, "isactive", `status produk tidak dikenali ("${b.ambil("isactive")}")`);
    }
    return {
      baris: b.baris, kode: teks(b, "kode").toUpperCase(), nama: teks(b, "nama_produk"),
      harga: rupiah(b.ambil("harga"), lok(sp, b, "harga")), kategori: teks(b, "kategori").toLowerCase(),
      aktif: aktif === "aktif" || aktif === "true",
    };
  });

  const periode = spr.baris.map((b): PeriodeCsv => ({
    baris: b.baris, bulan: bulan(b.ambil("bulan"), lok(spr, b, "bulan")), tahun: tahun(b.ambil("tahun"), lok(spr, b, "tahun")),
    tgl_mulai: tanggal(b.ambil("tgl_mulai"), lok(spr, b, "tgl_mulai")),
    tgl_selesai: tanggal(b.ambil("tgl_selesai"), lok(spr, b, "tgl_selesai")),
    status: teks(b, "status"), hk: bulat(b.ambil("hk_target_kpi"), lok(spr, b, "hk_target_kpi")),
  }));

  const dasar = (s: Sheet, b: Baris) => ({
    baris: b.baris, id_karyawan: teks(b, "id_karyawan").toUpperCase(), nama: teks(b, "nama_karyawan"),
    bulan: bulan(b.ambil("bulan"), lok(s, b, "bulan")), tahun: tahun(b.ambil("tahun"), lok(s, b, "tahun")),
  });

  const target = st.baris.map((b): TargetCsv => ({ ...dasar(st, b), ...kpi(st, b, bulat) }));
  const realisasiCsv = sr.baris.map((b): RealisasiCsv => ({
    ...dasar(sr, b), ...kpi(sr, b, realisasi), status: teks(b, "status_kpi") ? statusKpi(sr, b, "status_kpi") : null,
  }));

  const adaReal = ["real_ecp1", "real_ecp2", "real_ecgdp", "real_omset"].every((k) => si.punya(k));
  const insentif = si.baris.map((b): InsentifCsv => {
    const r = (k: string) => rupiah(b.ambil(k), lok(si, b, k));
    const sb = teks(b, "status_bayar").toLowerCase();
    if (sb !== "sudah" && sb !== "belum") {
      throw new GalatFormat(si.file, b.baris, "status_bayar", `status bayar tidak dikenali ("${b.ambil("status_bayar")}")`);
    }
    const re = (k: string) => realisasi(b.ambil(k), lok(si, b, k));
    return {
      ...dasar(si, b), id_insentif: teks(b, "id_insentif").toUpperCase(), status: statusKpi(si, b, "status_kpi"),
      ec_p1: r("insentif_ec_p1"), ec_p2: r("insentif_ec_p2"), ec_gdp: r("insentif_ec_gdp"), omset: r("insentif_ec_omset"),
      total: r("total_insentif"), sudah: sb === "sudah",
      real: adaReal ? { ec_p1: re("real_ecp1"), ec_p2: re("real_ecp2"), ec_gdp: re("real_ecgdp"), omset: re("real_omset") } : null,
    };
  });

  const slip = ss.baris.map((b): SlipCsv => {
    const r = (k: string) => rupiah(b.ambil(k), lok(ss, b, k));
    return {
      ...dasar(ss, b), id_slip: teks(b, "id_slip").toUpperCase(), id_insentif: teks(b, "id_insentif").toUpperCase(),
      hk_target: bulat(b.ambil("hk_target"), lok(ss, b, "hk_target")), hk_aktual: bulat(b.ambil("hk_aktual"), lok(ss, b, "hk_aktual")),
      gaji: r("gaji"), bensin: r("uang_bensin"), makan: r("uang_makan"), tunjangan: r("tunj_tetap"), insentif: r("insentif"),
      sub_total: r("sub_total"), pph21: r("pph_21"), bpjs_tk: r("bpjs_tk"), bpjs_kes: r("bpjs_kes"), jaminan: r("jaminan"),
      biaya_tf: r("biaya_tf"), total_potongan: r("total_potongan"), diterima: r("diterima"),
    };
  });

  // Kolom PENJUALAN: kolom tetap + pasangan EC_<kode>/QTY_<kode>. Kolom lain → format tidak dikenali.
  const tetap = new Set(["tanggal", "nama_karyawan", "call", "ec_p1", "ec_p2", "qty", "total_nominal_rokok", "tunai_gonusa", "nplus"]);
  const kolomProduk: string[] = [];
  for (const h of sj.header) {
    if (tetap.has(h)) continue;
    const m = /^(ec|qty)_(.+)$/.exec(h);
    if (!m) throw new Error(`${sj.file}: kolom "${h}" tidak dikenali (bukan kolom tetap atau EC_/QTY_<kode produk>)`);
    const kode = m[2].toUpperCase();
    if (!kolomProduk.includes(kode)) kolomProduk.push(kode);
  }
  for (const k of kolomProduk) {
    if (!sj.punya("ec_" + k.toLowerCase()) || !sj.punya("qty_" + k.toLowerCase())) {
      throw new Error(`${sj.file}: kolom produk ${k} tidak lengkap (butuh EC_${k} dan QTY_${k})`);
    }
  }
  const penjualan = sj.baris.map((b): PenjualanCsv => {
    const n = (k: string) => bulat(b.ambil(k), lok(sj, b, k));
    return {
      baris: b.baris, tanggal: tanggal(b.ambil("tanggal"), lok(sj, b, "tanggal")), nama: teks(b, "nama_karyawan"),
      call: n("call"), ec_p1: n("ec_p1"), ec_p2: n("ec_p2"),
      item: kolomProduk.map((k) => ({ kolom: k, ec: n("ec_" + k.toLowerCase()), qty: n("qty_" + k.toLowerCase()) })),
      qty_sheet: n("qty"), nominal_sheet: rupiah(b.ambil("total_nominal_rokok"), lok(sj, b, "total_nominal_rokok")),
      tunai_gonusa: rupiah(b.ambil("tunai_gonusa"), lok(sj, b, "tunai_gonusa")), nplus: n("nplus"),
    };
  });

  const semua = { karyawan: sk, produk: sp, penjualan: sj, periode: spr, target: st, realisasi: sr, insentif: si, slip: ss };
  const peta = <T>(f: (s: Sheet) => T) =>
    Object.fromEntries(Object.entries(semua).map(([k, s]) => [k, f(s)])) as Record<keyof typeof SHEET, T>;
  return {
    file: peta((s) => s.file), header: peta((s) => s.header), dibaca: peta((s) => s.baris.length),
    karyawan, produk, periode, target, realisasi: realisasiCsv, insentif, slip, penjualan, kolomProduk,
  };
}
