import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { NAMA_BULAN, formatRupiah } from "@/lib/format";
import { PENERIMAAN, daftarPotongan, type BarisSlip } from "@/lib/validasi/slip";

export type GambarPdf = { data: Buffer; format: "png" | "jpg" };

export type DataPdfSlip = {
  slip: BarisSlip;
  namaPimpinan: string | null;
  jabatanPimpinan: string | null;
  tglCetak: string; // YYYY-MM-DD (WIB)
  header: GambarPdf | null;
  footer: GambarPdf | null;
  ttd: GambarPdf | null;
};

/** "2026-10-30" → "30 Oktober 2026" */
export function tanggalPanjang(tanggal: string): string {
  const [t, b, h] = tanggal.split("-").map(Number);
  return `${h} ${NAMA_BULAN[b - 1]} ${t}`;
}

const HITAM = "#09090b";
const ABU = "#71717a";
const GARIS = "#d4d4d8";

const s = StyleSheet.create({
  page: { paddingTop: 24, paddingBottom: 24, paddingHorizontal: 28, fontFamily: "Helvetica", fontSize: 8.5, color: HITAM },
  header: { width: "100%", maxHeight: 64, objectFit: "contain", marginBottom: 10 },
  judul: { fontSize: 12, fontFamily: "Helvetica-Bold", textAlign: "center", letterSpacing: 1 },
  subjudul: { fontSize: 9, textAlign: "center", marginTop: 2, marginBottom: 10, color: ABU },
  info: { flexDirection: "row", borderTopWidth: 1, borderBottomWidth: 1, borderColor: HITAM, paddingVertical: 6, marginBottom: 10 },
  infoKolom: { flex: 1, gap: 3 },
  infoBaris: { flexDirection: "row" },
  infoLabel: { width: 58, color: ABU },
  infoNilai: { flex: 1, fontFamily: "Helvetica-Bold" },
  duaKolom: { flexDirection: "row", gap: 12 },
  kolom: { flex: 1 },
  kolomJudul: { fontFamily: "Helvetica-Bold", fontSize: 9, paddingBottom: 3, borderBottomWidth: 1, borderColor: HITAM, marginBottom: 2 },
  baris: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5, borderBottomWidth: 0.5, borderColor: GARIS },
  angka: { textAlign: "right" },
  barisTotal: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, fontFamily: "Helvetica-Bold" },
  diterima: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: HITAM,
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
  },
  tempat: { marginTop: 14, textAlign: "right" },
  ttdBaris: { flexDirection: "row", marginTop: 6 },
  ttdKolom: { flex: 1, alignItems: "center" },
  ttdLabel: { color: ABU },
  ttdRuang: { height: 44, justifyContent: "center", alignItems: "center", marginVertical: 2 },
  ttdGambar: { maxHeight: 42, maxWidth: 100, objectFit: "contain" },
  ttdNama: { fontFamily: "Helvetica-Bold", borderTopWidth: 0.75, borderColor: HITAM, paddingTop: 2, minWidth: 110, textAlign: "center" },
  ttdJabatan: { color: ABU, marginTop: 1 },
  footer: { position: "absolute", left: 28, right: 28, bottom: 18, alignItems: "center" },
  footerGambar: { maxHeight: 30, maxWidth: 140, objectFit: "contain", marginBottom: 3 },
  footerTeks: { fontSize: 6.5, color: ABU },
});

function Baris({ label, nilai }: { label: string; nilai: number }) {
  return (
    <View style={s.baris}>
      <Text>{label}</Text>
      <Text style={s.angka}>{formatRupiah(nilai)}</Text>
    </View>
  );
}

export function PdfSlip({ data }: { data: DataPdfSlip }) {
  const { slip } = data;
  const info: [string, string][] = [
    ["Nama", slip.nama],
    ["Jabatan", slip.jabatan || "Motorist Office"],
    ["DSO", slip.dso || "Kuningan"],
  ];
  const infoKanan: [string, string][] = [
    ["No. Slip", slip.nomor_slip],
    ["Tgl Cetak", tanggalPanjang(data.tglCetak)],
    ["Hari Kerja", `${slip.hk_aktual} / ${slip.hk_target} Hari`],
  ];

  return (
    <Document title={`Slip Gaji ${slip.nama} ${NAMA_BULAN[slip.bulan - 1]} ${slip.tahun}`} author="CWS Kuningan">
      <Page size="A5" style={s.page}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- Image react-pdf, bukan <img> */}
        {data.header && <Image src={data.header} style={s.header} />}
        <Text style={s.judul}>SLIP GAJI KARYAWAN</Text>
        <Text style={s.subjudul}>
          {NAMA_BULAN[slip.bulan - 1]} {slip.tahun}
        </Text>

        <View style={s.info}>
          {[info, infoKanan].map((kolom, i) => (
            <View key={i} style={s.infoKolom}>
              {kolom.map(([label, nilai]) => (
                <View key={label} style={s.infoBaris}>
                  <Text style={s.infoLabel}>{label}</Text>
                  <Text style={s.infoNilai}>{nilai}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        <View style={s.duaKolom}>
          <View style={s.kolom}>
            <Text style={s.kolomJudul}>Penerimaan</Text>
            {PENERIMAAN.map((k) => (
              <Baris key={k.kunci} label={k.label} nilai={Number(slip[k.kunci])} />
            ))}
            <View style={s.barisTotal}>
              <Text>Total Pendapatan</Text>
              <Text>{formatRupiah(slip.total_penerimaan)}</Text>
            </View>
          </View>
          <View style={s.kolom}>
            <Text style={s.kolomJudul}>Potongan</Text>
            {daftarPotongan(slip).map((k) => (
              <Baris key={k.kunci} label={k.label} nilai={Number(slip[k.kunci])} />
            ))}
            <View style={s.barisTotal}>
              <Text>Total Potongan</Text>
              <Text>{formatRupiah(slip.total_potongan)}</Text>
            </View>
          </View>
        </View>

        <View style={s.diterima}>
          <Text>Total Diterima</Text>
          <Text>{formatRupiah(slip.diterima)}</Text>
        </View>

        <Text style={s.tempat}>Kuningan, {tanggalPanjang(slip.tanggal_bayar)}</Text>
        <View style={s.ttdBaris}>
          <View style={s.ttdKolom}>
            <Text style={s.ttdLabel}>Disetujui oleh,</Text>
            <View style={s.ttdRuang}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- Image react-pdf, bukan <img> */}
              {data.ttd && <Image src={data.ttd} style={s.ttdGambar} />}
            </View>
            <Text style={s.ttdNama}>{data.namaPimpinan || " "}</Text>
            <Text style={s.ttdJabatan}>{data.jabatanPimpinan || " "}</Text>
          </View>
          <View style={s.ttdKolom}>
            <Text style={s.ttdLabel}>Diterima oleh,</Text>
            <View style={s.ttdRuang} />
            <Text style={s.ttdNama}>{slip.nama}</Text>
            <Text style={s.ttdJabatan}>{slip.jabatan || "Motorist Office"}</Text>
          </View>
        </View>

        <View style={s.footer} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image react-pdf, bukan <img> */}
          {data.footer && <Image src={data.footer} style={s.footerGambar} />}
          <Text style={s.footerTeks}>Dokumen ini diterbitkan otomatis oleh sistem Admin CWS Kuningan</Text>
        </View>
      </Page>
    </Document>
  );
}
