// Pencocokan & validasi data sheet terhadap keadaan DB (tanpa menulis apa pun).
// Relasi final selalu lewat uuid: nama → id_karyawan → profiles.id, kolom produk → produk.kode → produk.id.
import type { Client } from "pg";
import type { DataSheet, InsentifCsv, KaryawanCsv, PenjualanCsv, SlipCsv, TargetCsv } from "./baca.ts";
import { ALIAS_KOLOM_PRODUK, BANK_VALID, DOMAIN_EMAIL_PENGGANTI, LEWATI_ID_KARYAWAN, PANJANG_REK, PERIODE_TAMBAHAN, STATUS_KARYAWAN } from "./config.ts";
import { hariIso, labelPeriode } from "./format.ts";

export type Detail = {
  jenis: string; sheet: string; baris: number | null; kunci: string; keterangan: string;
  nilai_sheet?: string | number | null; nilai_sistem?: string | number | null;
};

export type KaryawanRencana = {
  id_karyawan: string; nama: string; email: string; dso: string | null; jabatan: string | null;
  no_hp: string | null; tanggal_masuk: string | null; status: "aktif" | "nonaktif"; bank: string | null; no_rek: string | null;
  /** A: tidak ada di Karyawan.csv. */
  pengganti: boolean;
  /** Akun Auth sudah ada (user id) atau null = dibuat. */
  user_id_ada: string | null;
  /** Profil sudah ada sebelum migrasi (tidak dicatat di migrasi_baris). */
  profil_ada: boolean;
  catatan: string[];
};

export type PeriodeRencana = {
  bulan: number; tahun: number; tgl_mulai: string; tgl_selesai: string;
  /** null = otomatis Senin–Jumat. */
  hk_sheet: number | null; tambahan: boolean;
};

export type RekapRencana = PenjualanCsv & { id_karyawan: string; produk: { produk_id: string; kode: string; ec: number; qty: number }[] };

export type Rencana = {
  adminId: string;
  karyawan: KaryawanRencana[];
  namaKeId: Map<string, string>;
  produkKode: Map<string, { id: string; kode: string; kategori: string; peran_kpi: string | null; nama: string }>;
  hargaSheet: { produk_id: string; kode: string; harga: number }[];
  periode: PeriodeRencana[];
  periodeTerbaru: PeriodeRencana;
  periodeSebelumTerbaru: PeriodeRencana | null;
  target: TargetCsv[];
  rekap: RekapRencana[];
  insentif: (InsentifCsv & { status_bayar_final: "sudah" | "belum"; dipakai_slip: string | null })[];
  /** insentif_tautan: ID_Insentif yang ditautkan ke slip (null = tidak ditautkan). */
  slip: (SlipCsv & { insentif_tautan: string | null })[];
  tanggalTertua: string | null;
  detail: Detail[];
  /** Menghalangi --tulis (ketidakcocokan arsip, data DB bertabrakan). */
  penghalang: string[];
  ditolak: Record<string, number>;
  diimporRencana: Record<string, number>;
};

const kunciNama = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const kunciPeriode = (b: number, t: number) => `${t}-${String(b).padStart(2, "0")}`;

export async function susunRencana(db: Client, data: DataSheet, hariIni: string): Promise<Rencana> {
  const detail: Detail[] = [];
  const penghalang: string[] = [];
  const ditolak: Record<string, number> = {};
  const tolak = (sheet: string, baris: number | null, kunci: string, alasan: string) => {
    detail.push({ jenis: "ditolak", sheet, baris, kunci, keterangan: alasan });
    ditolak[sheet] = (ditolak[sheet] ?? 0) + 1;
  };
  const catat = (jenis: string, sheet: string, baris: number | null, kunci: string, keterangan: string,
    nilai_sheet?: string | number | null, nilai_sistem?: string | number | null) =>
    detail.push({ jenis, sheet, baris, kunci, keterangan, nilai_sheet, nilai_sistem });

  // ---------- Keadaan DB ----------
  const admin = await db.query<{ id: string }>(
    "select id from public.profiles where role = 'admin' and status = 'aktif' order by dibuat_pada limit 1");
  if (admin.rowCount === 0) throw new Error("Belum ada admin aktif di database");
  const adminId = admin.rows[0].id;

  const profil = await db.query<{ id: string; id_karyawan: string | null; email: string | null; role: string }>(
    "select id, id_karyawan, lower(email) as email, role::text from public.profiles");
  const authUser = await db.query<{ id: string; email: string }>("select id, lower(email) as email from auth.users");
  const userPerEmail = new Map(authUser.rows.map((u) => [u.email, u.id]));
  const profilPerId = new Map(profil.rows.map((p) => [p.id, p]));

  const produkDb = await db.query<{ id: string; kode: string; nama: string; kategori: string; peran_kpi: string | null; is_active: boolean }>(
    "select id, kode, nama, kategori::text, peran_kpi::text, is_active from public.produk");
  const produkKode = new Map(produkDb.rows.map((p) => [p.kode, p]));

  // ---------- Karyawan ----------
  const csvPerId = new Map<string, KaryawanCsv>();
  for (const k of data.karyawan) {
    if (LEWATI_ID_KARYAWAN.has(k.id_karyawan)) { tolak("Karyawan", k.baris, k.id_karyawan, "Akun uji lama (keputusan B)"); continue; }
    if (csvPerId.has(k.id_karyawan)) throw new Error(`Karyawan.csv baris ${k.baris}: ID ${k.id_karyawan} dobel`);
    csvPerId.set(k.id_karyawan, k);
  }
  // Nama per ID dari sheet lain (untuk karyawan yang tidak ada di Karyawan.csv dan pemetaan nama PENJUALAN).
  const namaPerId = new Map<string, Map<string, number>>();
  const tambahNama = (id: string, nama: string) => {
    if (!id || !nama) return;
    const m = namaPerId.get(id) ?? new Map<string, number>();
    m.set(nama, (m.get(nama) ?? 0) + 1);
    namaPerId.set(id, m);
  };
  for (const r of [...data.target, ...data.insentif, ...data.slip]) tambahNama(r.id_karyawan, r.nama);
  for (const r of data.realisasi) if (!namaPerId.has(r.id_karyawan)) tambahNama(r.id_karyawan, r.nama);

  const karyawan: KaryawanRencana[] = [];
  const emailDipakai = new Set<string>();
  const tambahKaryawan = (k: Omit<KaryawanRencana, "user_id_ada" | "profil_ada" | "catatan">, catatan: string[]) => {
    if (emailDipakai.has(k.email)) throw new Error(`Email ${k.email} dipakai lebih dari satu karyawan`);
    emailDipakai.add(k.email);
    const userId = userPerEmail.get(k.email) ?? null;
    const p = userId ? profilPerId.get(userId) : undefined;
    if (p && p.role === "admin") throw new Error(`Email karyawan ${k.id_karyawan} sudah dipakai akun admin`);
    const lain = profil.rows.find((x) => x.id_karyawan?.toUpperCase() === k.id_karyawan && x.id !== userId);
    if (lain) {
      penghalang.push(`ID ${k.id_karyawan} sudah dipakai profil lain (email berbeda)`);
      catat("konflik_profil", "Karyawan", null, k.id_karyawan, "ID karyawan sudah dipakai profil dengan email lain");
    }
    karyawan.push({ ...k, user_id_ada: userId, profil_ada: !!p, catatan });
  };

  for (const k of csvPerId.values()) {
    const catatan: string[] = [];
    if (!k.email) throw new Error(`Karyawan.csv baris ${k.baris}: email ${k.id_karyawan} kosong`);
    let bank: string | null = k.bank_asli ? k.bank_asli.toUpperCase() : null;
    if (bank && !BANK_VALID.has(bank)) {
      catatan.push(`bank "${k.bank_asli}" tidak dikenal → LAINNYA`);
      catat("bank_lainnya", "Karyawan", k.baris, k.id_karyawan, `Bank "${k.bank_asli}" disimpan sebagai LAINNYA`);
      bank = "LAINNYA";
    }
    const panjang = bank ? PANJANG_REK[bank] : undefined;
    if (k.no_rek && panjang && k.no_rek.length !== panjang) {
      catatan.push(`No_Rek ${k.no_rek.length} digit (lazim ${panjang}) — cek angka 0 di depan`);
      catat("no_rek_cek", "Karyawan", k.baris, k.id_karyawan, `No_Rek ${k.no_rek.length} digit, lazim ${panjang} untuk ${bank}`);
    }
    if (k.no_hp && k.no_hp !== k.no_hp_asli.replace(/\D/g, "")) catatan.push("No_HP diberi awalan 0");
    if (k.no_rek && k.no_rek !== k.no_rek_asli) catatan.push("No_Rek: pemisah dibuang");
    const status = STATUS_KARYAWAN[k.id_karyawan] ?? k.status;
    if (status !== k.status) {
      catatan.push(`Status ${status} dari admin (sheet: ${k.status})${status === "nonaktif" ? "; akun di-banned, tanpa password" : ""}`);
      catat("status_karyawan", "Karyawan", k.baris, k.id_karyawan, `Status sheet ${k.status} ditimpa admin → ${status}`);
    }
    tambahKaryawan({
      id_karyawan: k.id_karyawan, nama: k.nama, email: k.email, dso: k.dso, jabatan: k.jabatan, no_hp: k.no_hp,
      tanggal_masuk: k.tanggal_masuk, status, bank, no_rek: k.no_rek, pengganti: false,
    }, catatan);
  }
  for (const [id, nama] of namaPerId) {
    if (csvPerId.has(id) || LEWATI_ID_KARYAWAN.has(id) || !/^[A-Z]+\d+$/.test(id)) continue;
    const terbanyak = [...nama.entries()].sort((a, b) => b[1] - a[1])[0][0];
    tambahKaryawan({
      id_karyawan: id, nama: terbanyak, email: `${id.toLowerCase()}@${DOMAIN_EMAIL_PENGGANTI}`, dso: null, jabatan: null,
      no_hp: null, tanggal_masuk: null, status: "nonaktif", bank: null, no_rek: null, pengganti: true,
    }, ["Tidak ada di Karyawan.csv: profil nonaktif, akun di-banned (keputusan A)"]);
    catat("karyawan_pengganti", "Karyawan", null, id, `${terbanyak}: tidak ada di Karyawan.csv → profil nonaktif, email pengganti`);
  }
  const idKaryawan = new Set(karyawan.map((k) => k.id_karyawan));
  const namaResmi = new Map(karyawan.map((k) => [k.id_karyawan, k.nama]));

  // Nama → ID (PENJUALAN tidak punya kolom ID). Nama yang menunjuk >1 ID = ambigu.
  const namaKeId = new Map<string, string>();
  const ambigu = new Set<string>();
  const petakan = (nama: string, id: string) => {
    const n = kunciNama(nama);
    const lama = namaKeId.get(n);
    if (lama && lama !== id) ambigu.add(n);
    else namaKeId.set(n, id);
  };
  for (const k of karyawan) petakan(k.nama, k.id_karyawan);
  for (const [id, nama] of namaPerId) if (idKaryawan.has(id)) for (const n of nama.keys()) {
    if (kunciNama(n) !== kunciNama(namaResmi.get(id)!)) continue; // nama konflik tidak dipakai untuk pemetaan
    petakan(n, id);
  }
  for (const n of ambigu) namaKeId.delete(n);

  // Konflik ID vs nama di sheet ber-ID: relasi tetap lewat ID.
  const cekNama = (sheet: string, r: { baris: number; id_karyawan: string; nama: string }) => {
    const resmi = namaResmi.get(r.id_karyawan);
    if (resmi && r.nama && kunciNama(resmi) !== kunciNama(r.nama)) {
      catat("konflik_id_nama", sheet, r.baris, r.id_karyawan, `Nama di sheet "${r.nama}" ≠ "${resmi}"; relasi memakai ID_Karyawan`);
    }
  };

  // ---------- Produk ----------
  const hargaSheet: Rencana["hargaSheet"] = [];
  const kodeSheet = new Set<string>();
  /** Kode Master_Produk → produk DB (by kode, atau nama bila kode DB berbeda, mis. Gonusa GNS001). */
  const sheetKeDb = new Map<string, { id: string; kode: string }>();
  for (const p of data.produk) {
    kodeSheet.add(p.kode);
    let d = produkKode.get(p.kode);
    if (!d) {
      d = produkDb.rows.find((x) => kunciNama(x.nama) === kunciNama(p.nama));
      if (d) catat("produk_cocok_nama", "Master_Produk", p.baris, p.kode, `Kode tidak ada di DB; cocok lewat nama → ${d.kode}`);
    }
    if (!d) throw new Error(`Master_Produk baris ${p.baris}: produk ${p.kode} (${p.nama}) tidak ada di database. Tambahkan dulu lewat menu produk.`);
    if (d.kategori !== p.kategori) catat("produk_beda", "Master_Produk", p.baris, p.kode, `Kategori sheet ${p.kategori} ≠ DB ${d.kategori} (DB tidak diubah)`);
    if (d.is_active !== p.aktif) catat("produk_beda", "Master_Produk", p.baris, p.kode, `Status aktif sheet ${p.aktif} ≠ DB ${d.is_active} (DB tidak diubah)`);
    hargaSheet.push({ produk_id: d.id, kode: d.kode, harga: p.harga });
    sheetKeDb.set(p.kode, d);
  }
  const produkKolom = new Map<string, { id: string; kode: string }>();
  for (const kol of data.kolomProduk) {
    const kode = ALIAS_KOLOM_PRODUK[kol] ?? kol;
    const d = sheetKeDb.get(kode) ?? produkKode.get(kode);
    if (!d) throw new Error(`Kolom PENJUALAN EC_/QTY_${kol} → kode ${kode} tidak ada di Master_Produk maupun database`);
    if (kode !== kol || d.kode !== kode) catat("alias_kolom", "PENJUALAN", 1, kol, `Kolom EC_${kol}/QTY_${kol} dipetakan ke produk ${d.kode}`);
    if (!kodeSheet.has(kode)) catat("produk_tanpa_master", "PENJUALAN", 1, kode, "Produk tidak ada di Master_Produk; harga dari DB");
    produkKolom.set(kol, d);
  }

  // ---------- Periode ----------
  const periode: PeriodeRencana[] = [];
  const periodeKunci = new Map<string, PeriodeRencana>();
  for (const p of data.periode) {
    const r: PeriodeRencana = { bulan: p.bulan, tahun: p.tahun, tgl_mulai: p.tgl_mulai, tgl_selesai: p.tgl_selesai, hk_sheet: p.hk, tambahan: false };
    if (periodeKunci.has(kunciPeriode(p.bulan, p.tahun))) throw new Error(`Periode_KPI baris ${p.baris}: ${labelPeriode(p.bulan, p.tahun)} dobel`);
    periodeKunci.set(kunciPeriode(p.bulan, p.tahun), r);
    periode.push(r);
  }
  for (const t of PERIODE_TAMBAHAN) {
    if (periodeKunci.has(kunciPeriode(t.bulan, t.tahun))) {
      catat("periode_tambahan_ada", "Periode_KPI", null, labelPeriode(t.bulan, t.tahun), "Sudah ada di Periode_KPI.csv; tambahan tidak dipakai");
      continue;
    }
    const r: PeriodeRencana = { ...t, hk_sheet: null, tambahan: true };
    periodeKunci.set(kunciPeriode(t.bulan, t.tahun), r);
    periode.push(r);
  }
  periode.sort((a, b) => a.tgl_mulai.localeCompare(b.tgl_mulai));
  for (let i = 1; i < periode.length; i++) {
    if (periode[i].tgl_mulai <= periode[i - 1].tgl_selesai) {
      throw new Error(`Periode ${labelPeriode(periode[i].bulan, periode[i].tahun)} bertumpuk dengan ${labelPeriode(periode[i - 1].bulan, periode[i - 1].tahun)}`);
    }
  }
  const urutBT = [...periode].sort((a, b) => kunciPeriode(a.bulan, a.tahun).localeCompare(kunciPeriode(b.bulan, b.tahun)));
  const periodeTerbaru = urutBT[urutBT.length - 1];
  const periodeSebelumTerbaru = urutBT.length > 1 ? urutBT[urutBT.length - 2] : null;
  const ada = await db.query<{ bulan: number; tahun: number; status: string }>(
    "select bulan, tahun, status::text from public.periode_kpi");
  for (const p of ada.rows) {
    if (periodeKunci.has(kunciPeriode(p.bulan, p.tahun))) {
      penghalang.push(`Periode ${labelPeriode(p.bulan, p.tahun)} sudah ada di database`);
    } else if (p.status === "aktif") {
      penghalang.push(`Periode ${labelPeriode(p.bulan, p.tahun)} di database berstatus aktif; periode terbaru migrasi tidak bisa diaktifkan`);
    }
  }
  const periodeTanggal = (tgl: string) => periode.find((p) => tgl >= p.tgl_mulai && tgl <= p.tgl_selesai) ?? null;

  // ---------- Target ----------
  const target: TargetCsv[] = [];
  const kunciTarget = new Set<string>();
  for (const t of data.target) {
    const k = `${t.id_karyawan}|${labelPeriode(t.bulan, t.tahun)}`;
    if (LEWATI_ID_KARYAWAN.has(t.id_karyawan)) { tolak("Target_KPI", t.baris, k, "Akun uji lama (keputusan B)"); continue; }
    if (!idKaryawan.has(t.id_karyawan)) { tolak("Target_KPI", t.baris, k, "ID karyawan tidak dikenal"); continue; }
    if (!periodeKunci.has(kunciPeriode(t.bulan, t.tahun))) { tolak("Target_KPI", t.baris, k, "Periode tidak ada"); continue; }
    if (kunciTarget.has(k)) { tolak("Target_KPI", t.baris, k, "Target dobel (karyawan + periode)"); continue; }
    kunciTarget.add(k);
    cekNama("Target_KPI", t);
    const p = periodeKunci.get(kunciPeriode(t.bulan, t.tahun))!;
    if (p.hk_sheet !== null && t.hk !== p.hk_sheet) {
      catat("hk_target_beda", "Target_KPI", t.baris, k, "HK target motoris ≠ HK target periode", t.hk, p.hk_sheet);
    }
    target.push(t);
  }

  // ---------- Rekap (PENJUALAN) ----------
  const rekap: RekapRencana[] = [];
  const kunciRekap = new Map<string, number>();
  for (const r of data.penjualan) {
    const kunci = `${r.nama}|${r.tanggal}`;
    const id = namaKeId.get(kunciNama(r.nama));
    if (!id) {
      const lewati = [...LEWATI_ID_KARYAWAN].some((x) => namaPerId.get(x)?.has(r.nama));
      tolak("PENJUALAN", r.baris, kunci, lewati ? "Akun uji lama (keputusan B)"
        : ambigu.has(kunciNama(r.nama)) ? "Nama karyawan ambigu (lebih dari satu ID)" : "Nama karyawan tidak cocok dengan ID mana pun");
      continue;
    }
    if (hariIso(r.tanggal) >= 6) {
      tolak("PENJUALAN", r.baris, kunci, "Rekap Sabtu/Minggu (keputusan No. 11)");
      catat("rekap_akhir_pekan", "PENJUALAN", r.baris, kunci, `Rekap ${hariIso(r.tanggal) === 6 ? "Sabtu" : "Minggu"} tidak diimpor`,
        `QTY ${r.qty_sheet}, nominal ${r.nominal_sheet}`);
      continue;
    }
    if (r.tanggal > hariIni) { tolak("PENJUALAN", r.baris, kunci, "Tanggal di masa depan"); continue; }
    const kk = `${id}|${r.tanggal}`;
    if (kunciRekap.has(kk)) {
      tolak("PENJUALAN", r.baris, kunci, `Rekap dobel (karyawan + tanggal), baris pertama ${kunciRekap.get(kk)} yang diimpor`);
      catat("rekap_duplikat", "PENJUALAN", r.baris, kunci, `Dobel dengan baris ${kunciRekap.get(kk)}`);
      continue;
    }
    if (r.nplus > 0) throw new Error(`PENJUALAN baris ${r.baris}: NPlus ${r.nplus} > 0 belum didukung migrasi (produk N+ tidak diketahui)`);
    kunciRekap.set(kk, r.baris);
    if (r.call === 0) catat("call_nol", "PENJUALAN", r.baris, kunci, "Call 0 (keputusan No. 22 menolak di aplikasi; data lama tetap diimpor)");
    if (!periodeTanggal(r.tanggal)) catat("rekap_luar_periode", "PENJUALAN", r.baris, kunci, "Tanggal di luar periode KPI mana pun (tidak masuk realisasi)");
    const produk = r.item.filter((i) => i.ec > 0 || i.qty > 0).map((i) => {
      const p = produkKolom.get(i.kolom)!;
      if (i.ec > i.qty) catat("ec_lebih_qty", "PENJUALAN", r.baris, `${kunci}|${p.kode}`, "EC > QTY (keputusan No. 21; data lama tetap diimpor)", i.ec, i.qty);
      return { produk_id: p.id, kode: p.kode, ec: i.ec, qty: i.qty };
    });
    rekap.push({ ...r, id_karyawan: id, produk });
  }
  const tanggalTertua = rekap.length ? rekap.map((r) => r.tanggal).sort()[0] : null;

  // ---------- Slip (dibaca dulu: menentukan status bayar insentif) ----------
  const slip: Rencana["slip"] = [];
  const kunciSlip = new Set<string>();
  const insentifPerKode = new Map(data.insentif.map((i) => [i.id_insentif, i]));
  const slipPerInsentif = new Map<string, string>();
  for (const s of data.slip) {
    const k = `${s.id_karyawan}|${labelPeriode(s.bulan, s.tahun)}`;
    if (LEWATI_ID_KARYAWAN.has(s.id_karyawan)) { tolak("Slip_Gaji", s.baris, k, "Akun uji lama (keputusan B)"); continue; }
    if (!idKaryawan.has(s.id_karyawan)) { tolak("Slip_Gaji", s.baris, k, "ID karyawan tidak dikenal"); continue; }
    if (kunciSlip.has(k)) { tolak("Slip_Gaji", s.baris, k, "Slip dobel (karyawan + bulan)"); continue; }
    kunciSlip.add(k);
    cekNama("Slip_Gaji", s);
    const terima = s.gaji + s.bensin + s.makan + s.tunjangan + s.insentif;
    const potong = s.pph21 + s.bpjs_tk + s.bpjs_kes + s.jaminan + s.biaya_tf;
    const cocok = [
      ["Sub_Total = Σ penerimaan", s.sub_total, terima],
      ["Total_Potongan = Σ potongan", s.total_potongan, potong],
      ["Diterima = Sub_Total − Total_Potongan", s.diterima, s.sub_total - s.total_potongan],
    ] as const;
    let ok = true;
    for (const [label, lembar, hitung] of cocok) {
      if (lembar !== hitung) {
        ok = false;
        catat("slip_tidak_cocok", "Slip_Gaji", s.baris, `${s.id_slip}|${k}`, label, lembar, hitung);
      }
    }
    if (!ok) { penghalang.push(`Slip ${s.id_slip} (${k}) tidak konsisten`); continue; }
    const negatif = (["gaji", "bensin", "makan", "tunjangan", "insentif", "pph21", "bpjs_tk", "bpjs_kes", "jaminan", "biaya_tf"] as const)
      .filter((f) => s[f] < 0);
    if (negatif.some((f) => f === "pph21" || !["jaminan", "biaya_tf", "bpjs_tk", "bpjs_kes"].includes(f))) {
      penghalang.push(`Slip ${s.id_slip} (${k}): nilai negatif di ${negatif.join(", ")} tidak didukung`);
      catat("slip_negatif", "Slip_Gaji", s.baris, `${s.id_slip}|${k}`, `Nilai negatif tidak didukung: ${negatif.join(", ")}`);
      continue;
    }
    for (const f of negatif) {
      catat("slip_negatif", "Slip_Gaji", s.baris, `${s.id_slip}|${k}`, `${f} negatif (mis. pengembalian jaminan), diimpor apa adanya`, s[f], null);
    }
    const ins = insentifPerKode.get(s.id_insentif);
    if (s.id_insentif && !ins) catat("slip_insentif_hilang", "Slip_Gaji", s.baris, s.id_slip, `ID_Insentif ${s.id_insentif} tidak ada di sheet Insentif`);
    if (ins) {
      const harap = s.bulan === 1 ? { b: 12, t: s.tahun - 1 } : { b: s.bulan - 1, t: s.tahun };
      if (ins.bulan !== harap.b || ins.tahun !== harap.t) {
        catat("slip_insentif_bulan", "Slip_Gaji", s.baris, s.id_slip, `Insentif ${labelPeriode(ins.bulan, ins.tahun)} bukan bulan N-1`);
      }
      if (ins.id_karyawan !== s.id_karyawan) catat("slip_insentif_karyawan", "Slip_Gaji", s.baris, s.id_slip, `Insentif ${ins.id_insentif} milik ${ins.id_karyawan}`);
      if (ins.total !== s.insentif) catat("slip_insentif_nilai", "Slip_Gaji", s.baris, s.id_slip, "Nilai insentif slip ≠ total insentif", s.insentif, ins.total);
    }
    slip.push({ ...s, insentif_tautan: ins && ins.id_karyawan === s.id_karyawan ? s.id_insentif : null });
  }
  // Satu insentif hanya boleh dipakai satu slip: pilih slip bulan N+1, selain itu slip pertama; sisanya tanpa tautan.
  for (const s of slip) {
    const ins = s.insentif_tautan ? insentifPerKode.get(s.insentif_tautan)! : null;
    if (!ins) continue;
    const lain = slip.find((x) => x !== s && x.insentif_tautan === s.insentif_tautan);
    if (!lain) continue;
    const nPlus1 = (x: SlipCsv) => (ins.bulan === 12 ? x.bulan === 1 && x.tahun === ins.tahun + 1 : x.bulan === ins.bulan + 1 && x.tahun === ins.tahun);
    if (nPlus1(lain) && !nPlus1(s) || (!nPlus1(s) && !nPlus1(lain) && slip.indexOf(lain) < slip.indexOf(s))) {
      catat("slip_insentif_dobel", "Slip_Gaji", s.baris, s.id_slip,
        `ID_Insentif ${ins.id_insentif} juga dipakai ${lain.id_slip}; slip ini tidak ditautkan ke insentif (nilai insentif slip tetap ${s.insentif})`);
      s.insentif_tautan = null;
    }
  }
  for (const s of slip) if (s.insentif_tautan) slipPerInsentif.set(s.insentif_tautan, s.id_slip);
  const ambilParam = await db.query<{ b: number; t: number; ada: boolean }>(
    `select x.b, x.t, public.parameter_gaji_untuk_bulan(x.b, x.t) is not null as ada
     from unnest($1::int[], $2::int[]) x(b, t)`, [slip.map((s) => s.bulan), slip.map((s) => s.tahun)]);
  for (const r of ambilParam.rows) if (!r.ada) penghalang.push(`Parameter gaji untuk slip ${labelPeriode(r.b, r.t)} belum ada`);

  // ---------- Insentif ----------
  const insentif: Rencana["insentif"] = [];
  const kunciIns = new Set<string>();
  for (const i of data.insentif) {
    const k = `${i.id_karyawan}|${labelPeriode(i.bulan, i.tahun)}`;
    if (LEWATI_ID_KARYAWAN.has(i.id_karyawan)) { tolak("Insentif", i.baris, k, "Akun uji lama (keputusan B)"); continue; }
    if (!idKaryawan.has(i.id_karyawan)) { tolak("Insentif", i.baris, k, "ID karyawan tidak dikenal"); continue; }
    if (i.bulan === periodeTerbaru.bulan && i.tahun === periodeTerbaru.tahun) {
      tolak("Insentif", i.baris, k, `Insentif ${labelPeriode(i.bulan, i.tahun)} di-generate sistem baru (keputusan E)`);
      continue;
    }
    if (!periodeKunci.has(kunciPeriode(i.bulan, i.tahun))) { tolak("Insentif", i.baris, k, "Periode tidak ada"); continue; }
    if (kunciIns.has(k)) { tolak("Insentif", i.baris, k, "Insentif dobel (karyawan + periode)"); continue; }
    kunciIns.add(k);
    cekNama("Insentif", i);
    if ([i.ec_p1, i.ec_p2, i.ec_gdp, i.omset, i.total].some((v) => v < 0)) {
      catat("insentif_tidak_cocok", "Insentif", i.baris, `${i.id_insentif}|${k}`, "Nilai insentif negatif");
      penghalang.push(`Insentif ${i.id_insentif} (${k}) bernilai negatif`);
      continue;
    }
    const jumlah = i.ec_p1 + i.ec_p2 + i.ec_gdp + i.omset;
    if (jumlah !== i.total) {
      catat("insentif_tidak_cocok", "Insentif", i.baris, `${i.id_insentif}|${k}`, "Total_Insentif = Σ komponen", i.total, jumlah);
      penghalang.push(`Insentif ${i.id_insentif} (${k}) tidak konsisten`);
      continue;
    }
    const dipakai = slipPerInsentif.get(i.id_insentif) ?? null;
    let status: "sudah" | "belum" = i.sudah ? "sudah" : "belum";
    if (i.sudah && !dipakai && periodeSebelumTerbaru && i.bulan === periodeSebelumTerbaru.bulan && i.tahun === periodeSebelumTerbaru.tahun) {
      status = "belum";
      catat("insentif_belum", "Insentif", i.baris, k, "Sheet: Sudah; diimpor BELUM — dibayar lewat slip bulan berikutnya di sistem baru (keputusan F)");
    } else if (i.sudah && !dipakai) {
      catat("insentif_tanpa_slip", "Insentif", i.baris, k, "Sudah dibayar tetapi tidak dipakai slip mana pun; tanggal bayar = tanggal bayar slip bulan berikutnya");
    } else if (!i.sudah && dipakai) {
      catat("insentif_belum_dipakai_slip", "Insentif", i.baris, k, `Status Belum tetapi dipakai slip ${dipakai}; status sheet dipertahankan`);
    }
    insentif.push({ ...i, status_bayar_final: status, dipakai_slip: dipakai });
  }
  // Slip yang insentifnya tidak ikut diimpor → insentif_id kosong.
  const insentifDiimpor = new Set(insentif.map((i) => i.id_insentif));
  for (const s of slip) {
    if (s.insentif_tautan && !insentifDiimpor.has(s.insentif_tautan)) {
      s.insentif_tautan = null;
      catat("slip_insentif_tidak_diimpor", "Slip_Gaji", s.baris, s.id_slip, `Insentif ${s.id_insentif} tidak diimpor; insentif_id slip dikosongkan (nilai insentif slip tetap)`);
    }
  }

  // Realisasi_KPI: hanya pembanding & override (keputusan D); baris yang tidak bisa dipakai dilaporkan.
  for (const r of data.realisasi) {
    const k = `${r.id_karyawan}|${labelPeriode(r.bulan, r.tahun)}`;
    if (LEWATI_ID_KARYAWAN.has(r.id_karyawan)) { tolak("Realisasi_KPI", r.baris, k, "Akun uji lama (keputusan B)"); continue; }
    if (!idKaryawan.has(r.id_karyawan)) { tolak("Realisasi_KPI", r.baris, k, "ID karyawan tidak dikenal"); continue; }
    if (!periodeKunci.has(kunciPeriode(r.bulan, r.tahun))) { tolak("Realisasi_KPI", r.baris, k, "Periode tidak ada"); continue; }
    cekNama("Realisasi_KPI", r);
  }

  return {
    adminId, karyawan, namaKeId, produkKode, hargaSheet, periode, periodeTerbaru, periodeSebelumTerbaru,
    target, rekap, insentif, slip, tanggalTertua, detail, penghalang, ditolak,
    diimporRencana: {
      Karyawan: karyawan.length, Master_Produk: hargaSheet.length, Periode_KPI: periode.length, Target_KPI: target.length,
      PENJUALAN: rekap.length, Insentif: insentif.length, Slip_Gaji: slip.length,
    },
  };
}
