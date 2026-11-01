import "server-only";
import ExcelJS from "exceljs";
import { formatPeriode, formatTanggal } from "@/lib/format";
import { LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";
import type { DataRekapHarian } from "@/lib/validasi/laporan";
import { KODE_REALISASI, LABEL_KPI, nilaiTarget, type LaporanInsentifGaji, type LaporanRealisasi } from "./data";

const FORMAT_ANGKA = "#,##0";
const FORMAT_Q = "0.00";
const TEBAL: Partial<ExcelJS.Font> = { bold: true };
const GARIS: Partial<ExcelJS.Borders> = {
  top: { style: "thin" },
  left: { style: "thin" },
  bottom: { style: "thin" },
  right: { style: "thin" },
};
const LATAR_HEADER: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E4E7" } };

function bukuBaru(): ExcelJS.Workbook {
  const buku = new ExcelJS.Workbook();
  buku.creator = "Motoris CWS";
  buku.created = new Date();
  return buku;
}

function gayaHeader(baris: ExcelJS.Row) {
  baris.eachCell((sel) => {
    sel.font = TEBAL;
    sel.fill = LATAR_HEADER;
    sel.border = GARIS;
    sel.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
}

function garisData(sheet: ExcelJS.Worksheet, dari: number, sampai: number, kolom: number) {
  for (let r = dari; r <= sampai; r++) {
    for (let c = 1; c <= kolom; c++) sheet.getCell(r, c).border = GARIS;
  }
}

export async function keBuffer(buku: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await buku.xlsx.writeBuffer());
}

// ---------- Rekap harian: satu sheet per tanggal kerja ----------
export function excelRekapHarian(data: DataRekapHarian): ExcelJS.Workbook {
  const buku = bukuBaru();
  const rokok = data.produk.map((p, i) => ({ p, i })).filter((x) => x.p.kategori === "rokok");
  const gonusa = data.produk.map((p, i) => ({ p, i })).filter((x) => x.p.kategori === "gonusa");
  const jumlahKolom = 4 + rokok.length * 4 + gonusa.length * 2;

  for (const hari of data.tanggal) {
    const sheet = buku.addWorksheet(hari.tanggal, { views: [{ state: "frozen", xSplit: 1, ySplit: 3 }] });
    sheet.getCell(1, 1).value = `REKAP HARIAN — ${formatTanggal(hari.tanggal)}`;
    sheet.getCell(1, 1).font = { bold: true, size: 13 };

    // Baris 2: grup (nama produk), baris 3: sub-kolom.
    const g = sheet.getRow(2);
    const s = sheet.getRow(3);
    ["Nama", "Call", "P1", "P2"].forEach((label, i) => {
      g.getCell(i + 1).value = label;
      sheet.mergeCells(2, i + 1, 3, i + 1);
    });
    let c = 5;
    for (const { p } of rokok) {
      g.getCell(c).value = p.label;
      sheet.mergeCells(2, c, 2, c + 3);
      ["EC", "QTY", "Q", "Nominal"].forEach((label, j) => (s.getCell(c + j).value = label));
      c += 4;
    }
    for (const { p } of gonusa) {
      g.getCell(c).value = p.label;
      sheet.mergeCells(2, c, 2, c + 1);
      ["EC", "QTY"].forEach((label, j) => (s.getCell(c + j).value = label));
      c += 2;
    }
    for (let k = 1; k <= jumlahKolom; k++) {
      g.getCell(k).value ??= null;
      s.getCell(k).value ??= null;
    }
    gayaHeader(g);
    gayaHeader(s);

    const total = new Array<number>(jumlahKolom + 1).fill(0);
    hari.baris.forEach((b, n) => {
      const baris = sheet.getRow(4 + n);
      const nilai: (number | string | null)[] = [b.nama, b.call, b.ec_p1, b.ec_p2];
      for (const { i } of rokok) {
        const v = b.nilai[i];
        nilai.push(v?.ec ?? 0, v?.qty ?? 0, v?.q ?? null, v?.nominal ?? 0);
      }
      for (const { i } of gonusa) {
        const v = b.nilai[i];
        nilai.push(v?.ec ?? 0, v?.qty ?? 0);
      }
      baris.values = nilai;
      nilai.forEach((v, k) => {
        if (k > 0 && typeof v === "number") total[k + 1] += v;
      });
    });

    const akhir = 4 + hari.baris.length;
    const barisTotal = sheet.getRow(akhir);
    barisTotal.getCell(1).value = "TOTAL";
    for (let k = 2; k <= jumlahKolom; k++) {
      // Q total = Σ QTY ÷ isi per bal (bukan jumlah Q yang sudah dibulatkan).
      barisTotal.getCell(k).value = total[k];
    }
    let kq = 5;
    for (const { p } of rokok) {
      barisTotal.getCell(kq + 2).value = p.isi_per_bal ? Math.round((total[kq + 1] / p.isi_per_bal) * 100) / 100 : null;
      kq += 4;
    }
    barisTotal.font = TEBAL;
    garisData(sheet, 4, akhir, jumlahKolom);

    // Format angka.
    for (let k = 2; k <= jumlahKolom; k++) sheet.getColumn(k).numFmt = FORMAT_ANGKA;
    kq = 5;
    for (let j = 0; j < rokok.length; j++, kq += 4) {
      sheet.getColumn(kq + 2).numFmt = FORMAT_Q;
      sheet.getColumn(kq + 3).width = 13;
    }
    sheet.getColumn(1).width = 22;
  }

  if (!data.tanggal.length) {
    const sheet = buku.addWorksheet("Kosong");
    sheet.getCell(1, 1).value = "Tidak ada hari kerja (Senin–Jumat) pada rentang ini.";
  }
  return buku;
}

// ---------- Realisasi KPI ----------
export function excelRealisasi(lap: LaporanRealisasi): ExcelJS.Workbook {
  const buku = bukuBaru();
  const sheet = buku.addWorksheet(`Realisasi ${formatPeriode(lap.periode.bulan, lap.periode.tahun)}`.slice(0, 31));
  sheet.getCell(1, 1).value = `LAPORAN REALISASI KPI — ${formatPeriode(lap.periode.bulan, lap.periode.tahun)}`;
  sheet.getCell(1, 1).font = { bold: true, size: 13 };
  sheet.getCell(2, 1).value = `${formatTanggal(lap.periode.tgl_mulai)} – ${formatTanggal(lap.periode.tgl_selesai)} · HK target ${lap.periode.hk_target}`;

  const jumlahKolom = 3 + KODE_REALISASI.length * 2 + 2;
  const g = sheet.getRow(4);
  const s = sheet.getRow(5);
  ["No", "ID", "Karyawan"].forEach((label, i) => {
    g.getCell(i + 1).value = label;
    sheet.mergeCells(4, i + 1, 5, i + 1);
  });
  let c = 4;
  for (const k of KODE_REALISASI) {
    g.getCell(c).value = LABEL_KPI[k];
    sheet.mergeCells(4, c, 4, c + 1);
    s.getCell(c).value = "Target";
    s.getCell(c + 1).value = "Realisasi";
    c += 2;
  }
  g.getCell(c).value = "Status";
  sheet.mergeCells(4, c, 5, c);
  g.getCell(c + 1).value = "Keterangan";
  sheet.mergeCells(4, c + 1, 5, c + 1);
  for (let k = 1; k <= jumlahKolom; k++) {
    g.getCell(k).value ??= null;
    s.getCell(k).value ??= null;
  }
  gayaHeader(g);
  gayaHeader(s);

  lap.baris.forEach((b, n) => {
    const r = b.realisasi;
    const nilai: (number | string | null)[] = [n + 1, b.motoris.id_karyawan ?? "", b.motoris.nama];
    for (const k of KODE_REALISASI) nilai.push(nilaiTarget(b.target, k), r ? r[k] : null);
    nilai.push(r ? LABEL_STATUS_KPI[r.status_kpi] : "Belum ada data", r?.is_override ? `Override: ${r.alasan ?? ""}` : "");
    sheet.getRow(6 + n).values = nilai;
  });
  garisData(sheet, 6, 5 + lap.baris.length, jumlahKolom);
  for (let k = 4; k < 4 + KODE_REALISASI.length * 2; k++) sheet.getColumn(k).numFmt = FORMAT_ANGKA;
  sheet.getColumn(3).width = 22;
  sheet.getColumn(jumlahKolom - 1).width = 16;
  sheet.getColumn(jumlahKolom).width = 30;
  return buku;
}

// ---------- Insentif & penggajian bulan X: dua sheet ----------
const LABEL_SLIP = { draft: "Draft", final: "Final", dibayar: "Dibayar" } as const;

export function excelInsentifGaji(lap: LaporanInsentifGaji): ExcelJS.Workbook {
  const buku = bukuBaru();
  const bulanIni = formatPeriode(lap.bulan, lap.tahun);
  const berikut = lap.bulan === 12 ? formatPeriode(1, lap.tahun + 1) : formatPeriode(lap.bulan + 1, lap.tahun);
  const sebelum = lap.bulan === 1 ? formatPeriode(12, lap.tahun - 1) : formatPeriode(lap.bulan - 1, lap.tahun);

  // Sheet 1: insentif periode KPI bulan X.
  const a = buku.addWorksheet("Insentif KPI");
  a.getCell(1, 1).value = `INSENTIF PERIODE KPI ${bulanIni.toUpperCase()}`;
  a.getCell(1, 1).font = { bold: true, size: 13 };
  a.getCell(2, 1).value = lap.periode ? `Dibayar di slip gaji ${berikut}.` : `Periode KPI ${bulanIni} belum dibuat.`;
  const kolomA = ["No", "ID", "Karyawan", "Status KPI", "EC P1", "EC P2", "EC GDP", "Omset", "Total", "Status bayar", "Dibayar pada", "Slip"];
  a.getRow(4).values = kolomA;
  gayaHeader(a.getRow(4));
  let totalInsentif = 0;
  lap.insentif.forEach((b, n) => {
    const i = b.insentif;
    totalInsentif += i?.total ?? 0;
    a.getRow(5 + n).values = [
      n + 1,
      b.motoris.id_karyawan ?? "",
      b.motoris.nama,
      i ? LABEL_STATUS_KPI[i.status_kpi] : "Belum di-generate",
      i?.insentif_ec_p1 ?? null,
      i?.insentif_ec_p2 ?? null,
      i?.insentif_ec_gdp ?? null,
      i?.insentif_omset ?? null,
      i?.total ?? null,
      i ? (i.status_bayar === "sudah" ? "Sudah dibayar" : "Belum dibayar") : "",
      i?.dibayar_pada ? formatTanggal(i.dibayar_pada) : "",
      i?.status_slip ? LABEL_SLIP[i.status_slip] : "",
    ];
  });
  const akhirA = 5 + lap.insentif.length;
  a.getRow(akhirA).values = ["", "", "TOTAL", "", null, null, null, null, totalInsentif];
  a.getRow(akhirA).font = TEBAL;
  garisData(a, 5, akhirA, kolomA.length);
  for (let k = 5; k <= 9; k++) a.getColumn(k).numFmt = FORMAT_ANGKA;
  a.getColumn(3).width = 22;
  a.getColumn(4).width = 16;
  a.getColumn(10).width = 14;
  a.getColumn(11).width = 14;

  // Sheet 2: slip gaji bulan X.
  const b = buku.addWorksheet("Slip Gaji");
  b.getCell(1, 1).value = `SLIP GAJI ${bulanIni.toUpperCase()}`;
  b.getCell(1, 1).font = { bold: true, size: 13 };
  b.getCell(2, 1).value = `Insentif di slip ini = insentif periode KPI ${sebelum}.`;
  const kolomB = ["No", "No. slip", "ID", "Karyawan", "HK aktual", "Insentif", "Total penerimaan", "Total potongan", "Diterima", "Status", "Dibayar pada"];
  b.getRow(4).values = kolomB;
  gayaHeader(b.getRow(4));
  const jml = { insentif: 0, terima: 0, potong: 0, diterima: 0 };
  lap.slip.forEach((s, n) => {
    jml.insentif += s.insentif;
    jml.terima += s.total_penerimaan;
    jml.potong += s.total_potongan;
    jml.diterima += s.diterima;
    b.getRow(5 + n).values = [
      n + 1,
      s.nomor_slip,
      s.id_karyawan ?? "",
      s.nama,
      s.hk_aktual,
      s.insentif,
      s.total_penerimaan,
      s.total_potongan,
      s.diterima,
      LABEL_SLIP[s.status],
      s.dibayar_pada ? formatTanggal(s.dibayar_pada.slice(0, 10)) : "",
    ];
  });
  const akhirB = 5 + lap.slip.length;
  b.getRow(akhirB).values = ["", "", "", "TOTAL", null, jml.insentif, jml.terima, jml.potong, jml.diterima];
  b.getRow(akhirB).font = TEBAL;
  garisData(b, 5, akhirB, kolomB.length);
  for (let k = 5; k <= 9; k++) b.getColumn(k).numFmt = FORMAT_ANGKA;
  b.getColumn(2).width = 20;
  b.getColumn(4).width = 22;
  for (let k = 6; k <= 9; k++) b.getColumn(k).width = 15;
  return buku;
}
