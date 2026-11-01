// Laporan migrasi: data-migrasi/laporan_migrasi.md (+ _detail.csv). Tanpa password; email & nomor disamarkan.
import fs from "node:fs";
import path from "node:path";
import type { Client } from "pg";
import type { DataSheet } from "./baca.ts";
import { ALASAN_OVERRIDE_STATUS } from "./config.ts";
import { tulisCsv } from "./csv.ts";
import { bulatSetengahAtas, labelPeriode, samarkanDigit, samarkanEmail } from "./format.ts";
import type { Rencana } from "./rencana.ts";
import type { HasilTulis } from "./tulis.ts";

const rp = (n: number) => n.toLocaleString("id-ID");
const kp = (b: number, t: number) => `${t}-${String(b).padStart(2, "0")}`;
const desimal = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ","));

type BarisRealisasi = { id_karyawan: string; ec_p1: number; ec_p2: number; ec_gdp: number; omset: number; call: number; kopi: number; hk_aktual: number; status_kpi: string; is_override: boolean; alasan: string | null; bulan: number; tahun: number };

export type Banding = {
  perBulan: { bulan: string; dibaca: number; rekap: number; qtySheet: number; qtySistem: number; nominalSheet: number; nominalSistem: number; tunaiSheet: number; tunaiSistem: number }[];
  realisasi: { periode: string; id_karyawan: string; nama: string; sumber: string; hk: string; status: string; selisih: string; penyebab: string }[];
  realisasiTanpaSheet: string[];
  periodeHk: { periode: string; tgl: string; hk: number; manual: boolean; tambahan: boolean }[];
};

export async function kumpulkanBanding(db: Client, data: DataSheet, r: Rencana, h: HasilTulis, userId: Map<string, string>): Promise<Banding> {
  const idPerUser = new Map([...userId.entries()].map(([k, v]) => [v, k]));
  const nama = new Map(r.karyawan.map((k) => [k.id_karyawan, k.nama]));

  // Total per bulan: sheet (baris yang diimpor) vs sistem (dari rekap & item tersimpan, harga snapshot).
  const rekapIds = (await db.query<{ baris_id: string }>("select baris_id from public.migrasi_baris where tabel = 'rekap_harian'")).rows.map((x) => x.baris_id);
  const sis = await db.query<{ id: string; karyawan_id: string; tanggal: string; qty: number; nominal: number; tunai: number }>(
    `select r.id, r.karyawan_id, r.tanggal, r.tunai_gonusa as tunai,
            coalesce(sum(i.qty) filter (where p.kategori = 'rokok'), 0)::bigint as qty,
            coalesce(sum(i.qty * i.harga) filter (where p.kategori = 'rokok'), 0)::bigint as nominal
     from public.rekap_harian r
     left join public.rekap_harian_item i on i.rekap_id = r.id
     left join public.produk p on p.id = i.produk_id
     where r.id = any($1::uuid[]) group by r.id`, [rekapIds]);
  const sisPer = new Map(sis.rows.map((x) => [`${idPerUser.get(x.karyawan_id)}|${x.tanggal}`, x]));
  const bulanan = new Map<string, Banding["perBulan"][number]>();
  const qtyBeda: { id: string; tanggal: string }[] = [];
  const ambil = (b: string) => {
    if (!bulanan.has(b)) bulanan.set(b, { bulan: b, dibaca: 0, rekap: 0, qtySheet: 0, qtySistem: 0, nominalSheet: 0, nominalSistem: 0, tunaiSheet: 0, tunaiSistem: 0 });
    return bulanan.get(b)!;
  };
  for (const x of data.penjualan) ambil(x.tanggal.slice(0, 7)).dibaca++;
  for (const x of r.rekap) {
    const m = ambil(x.tanggal.slice(0, 7));
    const s = sisPer.get(`${x.id_karyawan}|${x.tanggal}`);
    m.rekap++; m.qtySheet += x.qty_sheet; m.nominalSheet += x.nominal_sheet; m.tunaiSheet += x.tunai_gonusa;
    if (s) { m.qtySistem += Number(s.qty); m.nominalSistem += Number(s.nominal); m.tunaiSistem += Number(s.tunai); }
    if (s && Number(s.qty) !== x.qty_sheet) qtyBeda.push({ id: x.id_karyawan, tanggal: x.tanggal });
    if (s && (Number(s.nominal) !== x.nominal_sheet || Number(s.qty) !== x.qty_sheet)) {
      r.detail.push({ jenis: "nominal_qty_beda", sheet: "PENJUALAN", baris: x.baris, kunci: `${x.nama}|${x.tanggal}`,
        keterangan: Number(s.qty) !== x.qty_sheet ? `QTY rokok sheet ${x.qty_sheet} ≠ sistem ${s.qty}` : "Nominal rokok berbeda (harga)",
        nilai_sheet: x.nominal_sheet, nilai_sistem: Number(s.nominal) });
    }
  }

  // Realisasi: sheet (2 desimal dari Insentif Real_* bila ada) vs sistem baru (bilangan bulat, No. 18).
  const z = await db.query<BarisRealisasi & { karyawan_id: string }>(
    `select z.karyawan_id, z.ec_p1, z.ec_p2, z.ec_gdp, z.omset, z.call, z.kopi, z.hk_aktual, z.status_kpi::text, z.is_override, z.alasan, k.bulan, k.tahun
     from public.realisasi_kpi z join public.periode_kpi k on k.id = z.periode_id where z.periode_id = any($1::uuid[])`,
    [[...h.periodeId.values()]]);
  const sisReal = new Map(z.rows.map((x) => [`${idPerUser.get(x.karyawan_id)}|${kp(x.bulan, x.tahun)}`, x]));
  const realIns = new Map(data.insentif.filter((i) => i.real).map((i) => [`${i.id_karyawan}|${kp(i.bulan, i.tahun)}`, i.real!]));
  const dipakai = new Set<string>();
  const hasil: Banding["realisasi"] = [];
  for (const s of data.realisasi) {
    const k = `${s.id_karyawan}|${kp(s.bulan, s.tahun)}`;
    const y = sisReal.get(k);
    if (!y) continue;
    dipakai.add(k);
    const presisi = realIns.get(k);
    const lembar = { ec_p1: presisi?.ec_p1 ?? s.ec_p1, ec_p2: presisi?.ec_p2 ?? s.ec_p2, ec_gdp: presisi?.ec_gdp ?? s.ec_gdp, omset: presisi?.omset ?? s.omset, call: s.call, kopi: s.kopi };
    const hkBeda = s.hk !== y.hk_aktual;
    const per = r.periode.find((p) => p.bulan === s.bulan && p.tahun === s.tahun);
    const qtySheetBeda = !!per && qtyBeda.some((q) => q.id === s.id_karyawan && q.tanggal >= per.tgl_mulai && q.tanggal <= per.tgl_selesai);
    const selisih: string[] = [];
    const penyebab = new Set<string>();
    for (const [kpi, label] of [["ec_p1", "EC P1"], ["ec_p2", "EC P2"], ["ec_gdp", "EC GDP"], ["omset", "Omset"], ["call", "Call"], ["kopi", "Kopi"]] as const) {
      const a = lembar[kpi];
      const b = Number(y[kpi]);
      if (Math.abs(a - b) < 1e-9) continue;
      const sebab = hkBeda ? "HK" : kpi !== "kopi" && bulatSetengahAtas(a) === b ? "pembulatan No. 18"
        : kpi === "omset" && qtySheetBeda ? "QTY sheet ≠ Σ QTY produk" : "lainnya";
      penyebab.add(sebab);
      selisih.push(`${label} ${desimal(a)}→${b}`);
    }
    if (hkBeda) { penyebab.add("HK"); selisih.push(`HK ${s.hk}→${y.hk_aktual}`); }
    const statusSheet = s.status ?? "-";
    if (s.status && s.status !== y.status_kpi) { selisih.push(`status ${statusSheet}→${y.status_kpi}`); if (penyebab.size === 0) penyebab.add("lainnya"); }
    hasil.push({
      periode: labelPeriode(s.bulan, s.tahun), id_karyawan: s.id_karyawan, nama: nama.get(s.id_karyawan) ?? s.nama,
      sumber: !y.is_override ? "hitung ulang" : y.alasan === ALASAN_OVERRIDE_STATUS ? "override (status sheet)" : "override (tanpa rekap)", hk: `${s.hk} / ${y.hk_aktual}`,
      status: `${statusSheet} / ${y.status_kpi}`, selisih: selisih.join("; ") || "sama",
      penyebab: [...penyebab].join(", ") || "-",
    });
    if (selisih.length) {
      r.detail.push({ jenis: "realisasi_beda", sheet: "Realisasi_KPI", baris: s.baris, kunci: `${s.id_karyawan}|${labelPeriode(s.bulan, s.tahun)}`,
        keterangan: `${selisih.join("; ")} [${[...penyebab].join(", ")}]` });
    }
  }
  const tanpaSheet = [...sisReal.entries()].filter(([k]) => !dipakai.has(k)).map(([k, y]) => {
    const [id] = k.split("|");
    return `${labelPeriode(y.bulan, y.tahun)} — ${id} ${nama.get(id) ?? ""}: HK ${y.hk_aktual}, status ${y.status_kpi}`;
  });

  const ph = await db.query<{ bulan: number; tahun: number; tgl_mulai: string; tgl_selesai: string; hk_target: number; hk_target_manual: boolean }>(
    "select bulan, tahun, tgl_mulai, tgl_selesai, hk_target, hk_target_manual from public.periode_kpi where id = any($1::uuid[]) order by tgl_mulai",
    [[...h.periodeId.values()]]);
  return {
    perBulan: [...bulanan.values()].sort((a, b) => a.bulan.localeCompare(b.bulan)),
    realisasi: hasil.sort((a, b) => a.periode.localeCompare(b.periode) || a.id_karyawan.localeCompare(b.id_karyawan)),
    realisasiTanpaSheet: tanpaSheet,
    periodeHk: ph.rows.map((p) => ({
      periode: labelPeriode(p.bulan, p.tahun), tgl: `${p.tgl_mulai} s/d ${p.tgl_selesai}`, hk: p.hk_target, manual: p.hk_target_manual,
      tambahan: r.periode.some((q) => q.bulan === p.bulan && q.tahun === p.tahun && q.tambahan),
    })),
  };
}

function tabel(header: string[], rows: (string | number)[][]): string {
  if (rows.length === 0) return "_(tidak ada)_\n";
  const esc = (v: string | number) => String(v).replace(/\|/g, "\\|");
  return [`| ${header.join(" | ")} |`, `|${header.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n") + "\n";
}

export function tulisLaporan(dir: string, mode: string, data: DataSheet, r: Rencana, h: HasilTulis | null, b: Banding | null, galat: string | null): string {
  const L: string[] = [];
  const d = r.detail;
  L.push(`# Laporan migrasi data v1.3`, ``, `Mode: **${mode}** · dibuat ${new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB`, ``);
  if (galat) L.push(`> **Transaksi gagal:** ${galat}`, ``);
  if (r.penghalang.length) {
    L.push(`## ⛔ Penghalang --tulis (${r.penghalang.length})`, ``, ...r.penghalang.map((p) => `- ${p}`), ``);
  } else {
    L.push(`Tidak ada penghalang untuk --tulis.`, ``);
  }

  L.push(`## 1. Jumlah baris per sheet`, ``);
  const sheets: [keyof DataSheet["file"], string][] = [["karyawan", "Karyawan"], ["produk", "Master_Produk"], ["penjualan", "PENJUALAN"], ["periode", "Periode_KPI"],
    ["target", "Target_KPI"], ["realisasi", "Realisasi_KPI"], ["insentif", "Insentif"], ["slip", "Slip_Gaji"]];
  L.push(tabel(["Sheet", "File", "Dibaca", "Diimpor", "Ditolak"], sheets.map(([k, n]) => [
    n, data.file[k], data.dibaca[k],
    n === "Realisasi_KPI" ? "pembanding (tidak diimpor)" : (r.diimporRencana[n] ?? "-"),
    r.ditolak[n] ?? 0,
  ])));
  L.push(`Periode tambahan (keputusan C): ${r.periode.filter((p) => p.tambahan).map((p) => labelPeriode(p.bulan, p.tahun)).join(", ") || "-"}.`, ``);
  const alasan = new Map<string, number>();
  for (const x of d.filter((x) => x.jenis === "ditolak")) alasan.set(`${x.sheet}: ${x.keterangan}`, (alasan.get(`${x.sheet}: ${x.keterangan}`) ?? 0) + 1);
  L.push(`### Alasan ditolak`, ``, tabel(["Sheet: alasan", "Jumlah"], [...alasan.entries()]), ``);

  L.push(`## 2. Karyawan yang akan dibuat / diperbarui`, ``);
  L.push(tabel(["ID", "Nama", "Status", "Bank", "Email", "No_HP", "No_Rek (digit)", "Akun", "Catatan"], r.karyawan.map((k) => [
    k.id_karyawan, k.nama, k.status, k.bank ?? "-", samarkanEmail(k.email), samarkanDigit(k.no_hp, 4, 3),
    k.no_rek ? `${samarkanDigit(k.no_rek, 4, 2)} (${k.no_rek.length})` : "-",
    k.user_id_ada ? "pakai akun yang ada" : k.pengganti || k.status === "nonaktif" ? "baru, di-banned" : "baru, password sementara",
    k.catatan.join("; ") || "-",
  ])));
  L.push(`No_Rek disimpan sebagai teks digit; angka 0 di depan yang sudah hilang di sheet tidak bisa dipulihkan otomatis — cek panjang digitnya.`, ``);

  const daftar = (jenis: string[], judul: string, kolom = false, tingkat = "##") => {
    const x = d.filter((y) => jenis.includes(y.jenis));
    L.push(`${tingkat} ${judul} (${x.length})`, ``);
    L.push(kolom
      ? tabel(["Sheet", "Baris", "Kunci", "Keterangan", "Sheet", "Hitungan/DB"], x.map((y) => [y.sheet, y.baris ?? "-", y.kunci, y.keterangan, y.nilai_sheet ?? "-", y.nilai_sistem ?? "-"]))
      : tabel(["Sheet", "Baris", "Kunci", "Keterangan"], x.map((y) => [y.sheet, y.baris ?? "-", y.kunci, y.keterangan])));
    L.push("");
  };
  const tidakCocok = d.filter((y) => y.jenis === "ditolak" && /tidak cocok|ambigu|tidak dikenal/.test(y.keterangan));
  L.push(`## 3. Nama karyawan / produk tidak cocok (${tidakCocok.length})`, ``,
    tabel(["Sheet", "Baris", "Kunci", "Alasan"], tidakCocok.map((y) => [y.sheet, y.baris ?? "-", y.kunci, y.keterangan])), ``);
  daftar(["konflik_id_nama", "konflik_profil"], "4. Konflik ID vs nama (relasi memakai ID_Karyawan)");
  daftar(["produk_cocok_nama", "alias_kolom", "produk_tanpa_master", "produk_beda", "harga_baru", "harga_db_sesudah"], "5. Produk & harga", true);
  daftar(["rekap_duplikat"], "6. Rekap duplikat (karyawan + tanggal)");
  daftar(["rekap_akhir_pekan"], "7. Rekap Sabtu/Minggu (tidak diimpor)", true);
  daftar(["call_nol", "rekap_luar_periode", "ec_lebih_qty"], "8. Peringatan rekap (tetap diimpor)", true);

  if (b) {
    L.push(`## 9. Total per bulan (rekap yang diimpor)`, ``);
    L.push(tabel(["Bulan", "Baris dibaca", "Rekap diimpor", "QTY rokok sheet", "QTY rokok sistem", "Nominal rokok sheet", "Nominal rokok sistem", "Selisih nominal", "Tunai Gonusa sheet", "Tunai Gonusa sistem"],
      b.perBulan.map((m) => [m.bulan, m.dibaca, m.rekap, rp(m.qtySheet), rp(m.qtySistem), rp(m.nominalSheet), rp(m.nominalSistem), rp(m.nominalSistem - m.nominalSheet), rp(m.tunaiSheet), rp(m.tunaiSistem)])));
    L.push(`Nominal sistem = Σ QTY × harga snapshot (riwayat harga pada tanggal rekap). Detail per baris: jenis \`nominal_qty_beda\` di CSV detail.`, ``);

    L.push(`## 10. HK target periode`, ``);
    L.push(tabel(["Periode", "Rentang", "HK target", "Manual (≠ Senin–Jumat)", "Tambahan (C)"], b.periodeHk.map((p) => [p.periode, p.tgl, p.hk, p.manual ? "ya" : "-", p.tambahan ? "ya" : "-"])));
    daftar(["hk_target_beda"], "HK target motoris ≠ HK target periode", true, "###");

    L.push(`## 11. Realisasi per periode per motoris (sheet / sistem baru)`, ``);
    L.push(`Sheet: 2 desimal (kolom Real_* sheet Insentif bila ada, selain itu Realisasi_KPI). Sistem: bilangan bulat (keputusan No. 18). Penyebab: **pembulatan No. 18** = sistem = pembulatan setengah ke atas nilai sheet; **HK** = HK aktual berbeda; **QTY sheet ≠ Σ QTY produk** = kolom QTY total sheet berbeda dengan jumlah QTY per produk di periode itu; **lainnya** = perlu dicek.`, ``);
    const perPenyebab = new Map<string, number>();
    for (const x of b.realisasi) for (const p of x.penyebab.split(", ")) perPenyebab.set(p, (perPenyebab.get(p) ?? 0) + 1);
    L.push(tabel(["Penyebab", "Jumlah baris"], [...perPenyebab.entries()]), ``);
    L.push(tabel(["Periode", "ID", "Nama", "Sumber sistem", "HK sheet/sistem", "Status sheet/sistem", "Selisih (sheet→sistem)", "Penyebab"],
      b.realisasi.map((x) => [x.periode, x.id_karyawan, x.nama, x.sumber, x.hk, x.status, x.selisih, x.penyebab])));
    L.push(`### Realisasi sistem tanpa pembanding di sheet (${b.realisasiTanpaSheet.length})`, ``, ...(b.realisasiTanpaSheet.length ? b.realisasiTanpaSheet.map((x) => `- ${x}`) : ["_(tidak ada)_"]), ``);
  }
  if (h) {
    L.push(`### Override realisasi (keputusan D: pasangan periode–motoris tanpa rekap) — ${h.override.length}`, ``,
      h.override.length ? h.override.map((x) => `${x.periode} ${x.id_karyawan}`).join(", ") : "_(tidak ada)_", ``);
    L.push(`### Punya target tetapi tanpa rekap & tanpa realisasi sheet (HK 0) — ${h.tanpaRealisasi.length}`, ``,
      h.tanpaRealisasi.length ? h.tanpaRealisasi.map((x) => `${x.periode} ${x.id_karyawan}`).join(", ") : "_(tidak ada)_", ``);
    L.push(`### Override mengikuti realisasi sheet yang sudah dibayar (periode ditutup, status hitung ulang ≠ sheet) — ${h.overrideStatus.length}`, ``,
      `Alasan: "${ALASAN_OVERRIDE_STATUS}". Status setelah override tetap dihitung dari nilai terhadap target (keputusan No. 24b); baris bertanda ⚠ statusnya masih berbeda dengan sheet.`, ``,
      tabel(["Periode", "ID", "Nama", "Status sheet", "Status hitung ulang", "Status setelah override"], h.overrideStatus.map((x) => [
        x.periode, x.id_karyawan, r.karyawan.find((k) => k.id_karyawan === x.id_karyawan)?.nama ?? "", x.status_sheet, x.status_hitung,
        x.status_akhir === x.status_sheet ? x.status_akhir : `⚠ ${x.status_akhir}`,
      ])), ``);
  }

  L.push(`## 12. Insentif & slip (arsip apa adanya)`, ``);
  daftar(["insentif_tidak_cocok", "slip_tidak_cocok"], "Arsip tidak konsisten (menghalangi --tulis)", true, "###");
  const ip = new Map<string, { n: number; total: number; sudah: number; belum: number }>();
  for (const i of r.insentif) {
    const k = kp(i.bulan, i.tahun);
    const x = ip.get(k) ?? { n: 0, total: 0, sudah: 0, belum: 0 };
    x.n++; x.total += i.total; if (i.status_bayar_final === "sudah") x.sudah++; else x.belum++;
    ip.set(k, x);
  }
  L.push(`### Insentif per periode KPI`, ``, tabel(["Periode", "Baris", "Total (Rp)", "Sudah", "Belum"],
    [...ip.entries()].sort().map(([k, x]) => [k, x.n, rp(x.total), x.sudah, x.belum])));
  const sp = new Map<string, { n: number; terima: number; potong: number; diterima: number; insentif: number }>();
  for (const s of r.slip) {
    const k = kp(s.bulan, s.tahun);
    const x = sp.get(k) ?? { n: 0, terima: 0, potong: 0, diterima: 0, insentif: 0 };
    x.n++; x.terima += s.sub_total; x.potong += s.total_potongan; x.diterima += s.diterima; x.insentif += s.insentif;
    sp.set(k, x);
  }
  L.push(``, `### Slip gaji per bulan`, ``, tabel(["Bulan", "Slip", "Penerimaan", "Potongan", "Diterima", "Insentif di slip"],
    [...sp.entries()].sort().map(([k, x]) => [k, x.n, rp(x.terima), rp(x.potong), rp(x.diterima), rp(x.insentif)])));
  daftar(["insentif_belum", "insentif_tanpa_slip", "insentif_belum_dipakai_slip", "slip_insentif_hilang", "slip_insentif_bulan",
    "slip_insentif_karyawan", "slip_insentif_nilai", "slip_insentif_tidak_diimpor", "slip_insentif_dobel", "slip_negatif"], "Catatan insentif & slip", true, "###");

  if (h) {
    L.push(`## 13. Ringkasan penulisan (${mode === "--uji" ? "di-ROLLBACK" : "di-COMMIT"})`, ``);
    L.push(tabel(["Tabel", "Baris"], Object.entries(h.jumlah)));
    L.push(``, `Baris audit_log yang tercipta: **${h.auditBaru}**.`, ``);
  }
  L.push(`Detail lengkap: \`laporan_migrasi_detail.csv\`.`, ``);

  const file = path.join(dir, "laporan_migrasi.md");
  fs.writeFileSync(file, L.join("\n"), "utf8");
  tulisCsv(path.join(dir, "laporan_migrasi_detail.csv"), ["jenis", "sheet", "baris", "kunci", "keterangan", "nilai_sheet", "nilai_sistem"],
    d.map((x) => [x.jenis, x.sheet, x.baris, x.kunci, x.keterangan, x.nilai_sheet ?? null, x.nilai_sistem ?? null]));
  return file;
}
