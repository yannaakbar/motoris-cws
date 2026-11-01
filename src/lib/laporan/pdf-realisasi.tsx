import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatBulat, formatPeriode, formatTanggal, hariIniJakarta } from "@/lib/format";
import { LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";
import { KODE_REALISASI, LABEL_KPI, kurangDariTarget, nilaiTarget, type LaporanRealisasi } from "./data";

const HITAM = "#09090b";
const ABU = "#71717a";
const GARIS = "#d4d4d8";

const s = StyleSheet.create({
  page: { padding: 24, fontFamily: "Helvetica", fontSize: 8, color: HITAM },
  judul: { fontSize: 12, fontFamily: "Helvetica-Bold", textAlign: "center", letterSpacing: 1 },
  sub: { fontSize: 9, textAlign: "center", marginTop: 2, color: ABU },
  info: { flexDirection: "row", justifyContent: "space-between", marginTop: 10, marginBottom: 6, fontSize: 8, color: ABU },
  head: { flexDirection: "row", borderTopWidth: 1, borderBottomWidth: 1, borderColor: HITAM, fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: GARIS },
  no: { width: 20, padding: 3, textAlign: "center" },
  nama: { flex: 1, padding: 3 },
  kpi: { width: 58, padding: 3, textAlign: "right" },
  status: { width: 62, padding: 3, textAlign: "center" },
  kurang: { fontFamily: "Helvetica-Bold", textDecoration: "underline" },
  catatan: { marginTop: 8, fontSize: 7, color: ABU },
});

function PdfRealisasi({ lap, tglCetak }: { lap: LaporanRealisasi; tglCetak: string }) {
  const { periode } = lap;
  return (
    <Document title={`Realisasi KPI ${formatPeriode(periode.bulan, periode.tahun)}`} author="Motoris CWS">
      <Page size="A4" orientation="landscape" style={s.page}>
        <Text style={s.judul}>CWS KUNINGAN</Text>
        <Text style={s.sub}>LAPORAN REALISASI KPI</Text>
        <View style={s.info}>
          <Text>
            Periode {formatPeriode(periode.bulan, periode.tahun)} · {formatTanggal(periode.tgl_mulai)} – {formatTanggal(periode.tgl_selesai)} · HK target{" "}
            {periode.hk_target}
          </Text>
          <Text>Tanggal cetak: {formatTanggal(tglCetak)}</Text>
        </View>
        <View style={s.head} fixed>
          <Text style={s.no}>No</Text>
          <Text style={s.nama}>Karyawan</Text>
          {KODE_REALISASI.map((k) => (
            <Text key={k} style={s.kpi}>
              {LABEL_KPI[k]}
            </Text>
          ))}
          <Text style={s.status}>Status</Text>
        </View>
        {lap.baris.map((b, n) => (
          <View key={b.motoris.id} style={s.row} wrap={false}>
            <Text style={s.no}>{n + 1}</Text>
            <Text style={s.nama}>
              {b.motoris.nama}
              {b.motoris.id_karyawan ? ` (${b.motoris.id_karyawan})` : ""}
            </Text>
            {KODE_REALISASI.map((k) => (
              <Text key={k} style={[s.kpi, ...(kurangDariTarget(b, k) ? [s.kurang] : [])]}>
                {b.realisasi ? `${formatBulat(b.realisasi[k])} / ${formatBulat(nilaiTarget(b.target, k))}` : "—"}
              </Text>
            ))}
            <Text style={s.status}>
              {b.realisasi ? LABEL_STATUS_KPI[b.realisasi.status_kpi] : "Belum ada data"}
              {b.realisasi?.is_override ? "*" : ""}
            </Text>
          </View>
        ))}
        <Text style={s.catatan}>
          Angka = realisasi / target. Garis bawah tebal = di bawah target. * = override manual. Dokumen diterbitkan otomatis oleh sistem Motoris CWS.
        </Text>
      </Page>
    </Document>
  );
}

export async function renderPdfRealisasi(lap: LaporanRealisasi): Promise<Buffer> {
  return renderToBuffer(<PdfRealisasi lap={lap} tglCetak={hariIniJakarta()} />);
}
