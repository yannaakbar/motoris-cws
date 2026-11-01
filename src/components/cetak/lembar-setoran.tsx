import { formatRupiah, formatTanggalPanjang } from "@/lib/format";
import { keteranganSetoran } from "@/lib/laporan/setoran";
import { JUDUL_SETORAN, labelPecahan, type DataSetoran } from "@/lib/validasi/laporan";

const formatWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

/** CSS halaman: A4 potret, font 9 pt, header tabel diulang tiap halaman. */
export const CSS_CETAK_SETORAN = `
@page { size: A4 portrait; margin: 8mm; }
.lembar-setoran { font-size: 9pt; line-height: 1.25; }
.lembar-setoran thead { display: table-header-group; }
.lembar-setoran tr { break-inside: avoid; }
`;

// Lebar kolom per salinan (total ±93 mm dari 194 mm area cetak; 8 mm untuk garis potong).
const KOLOM = ["7mm", "30mm", "25mm", "31mm"];

function Garis() {
  return (
    <>
      <td className="p-0" aria-hidden />
      <td className="border-l border-dashed border-neutral-500 p-0" aria-hidden />
    </>
  );
}

/** Dua sel salinan (kiri & kanan) dengan garis potong di tengah. */
function Kembar({ children }: { children: React.ReactNode }) {
  return (
    <tr>
      <>{children}</>
      <Garis />
      <>{children}</>
    </tr>
  );
}

function Ringkasan({ d }: { d: DataSetoran }) {
  const ringkasan: [string, number, boolean?][] = [
    ["Setoran Tunai / Kanvas (Sub Total)", d.sub_total, true],
    ...(d.jenis === "rokok" ? ([["Total Transfer", d.total_transfer]] as [string, number][]) : []),
    ["Net Setoran", d.net_setoran, true],
    ...(d.jenis === "rokok" ? ([["Total Biaya", d.total_biaya]] as [string, number][]) : []),
    ["Jumlah Fisik Uang", d.jumlah_fisik, true],
    ["Uang Logam", d.uang_logam],
    ["Uang Kertas", d.uang_kertas, true],
  ];
  return (
    <div className="break-inside-avoid pt-2">
      <table className="w-full border-collapse">
        <tbody>
          {ringkasan.map(([label, nilai, tebal]) => (
            <tr key={label} className={tebal ? "font-bold" : undefined}>
              <td className="py-px pr-2">{label}</td>
              <td className="py-px text-right whitespace-nowrap tabular-nums">{formatRupiah(nilai)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 font-bold">Rincian uang kertas</div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-black">
            <th className="py-px text-left">Pecahan</th>
            <th className="py-px text-right">Lembar</th>
            <th className="py-px text-right">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {d.rincian_pecahan.map((p) => (
            <tr key={p.nominal} className="border-b border-neutral-300">
              <td className="py-px">{labelPecahan(p.nominal)}</td>
              <td className="py-px text-right tabular-nums">{p.lembar}</td>
              <td className="py-px text-right whitespace-nowrap tabular-nums">{formatRupiah(p.rp)}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td className="py-px" colSpan={2}>
              Total pecahan
            </td>
            <td className="py-px text-right whitespace-nowrap tabular-nums">{formatRupiah(d.total_pecahan)}</td>
          </tr>
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-4 pt-4 text-center">
        <div>
          <div>Dibuat oleh</div>
          <div className="mt-10 border-t border-black pt-px">{d.nama_pgl || "PGL/Admin"}</div>
          <div>PGL/Admin</div>
        </div>
        <div>
          <div>Diterima oleh</div>
          <div className="mt-10 border-t border-black pt-px">&nbsp;</div>
          <div>Cashier</div>
        </div>
      </div>
      {d.dicetak_pada && <p className="mt-2 text-[7pt] text-neutral-600">Dicetak {formatWaktu.format(new Date(d.dicetak_pada))}</p>}
    </div>
  );
}

/**
 * Setoran harian kanvas: dua salinan identik berdampingan kiri-kanan dalam SATU tabel,
 * sehingga baris kedua salinan selalu sejajar dan header (judul + kolom) diulang
 * otomatis bila tabel lanjut ke halaman berikutnya.
 */
export function LembarSetoran({ d }: { d: DataSetoran }) {
  // Garis dipasang per sel (bukan per baris) agar tidak menyeberangi garis potong.
  const judul = "border-y border-black px-1 py-0.5 align-bottom";
  const isi = "border-b border-neutral-300 px-1 py-0.5 align-top";
  return (
    <table className="lembar-setoran w-full max-w-[194mm] table-fixed border-collapse">
      <colgroup>
        {KOLOM.map((w, i) => (
          <col key={`k${i}`} style={{ width: w }} />
        ))}
        <col style={{ width: "4mm" }} />
        <col style={{ width: "4mm" }} />
        {KOLOM.map((w, i) => (
          <col key={`a${i}`} style={{ width: w }} />
        ))}
      </colgroup>
      <thead>
        <Kembar>
          <th colSpan={4} className="pb-0.5 text-center text-[11pt] font-bold tracking-wide uppercase">
            {JUDUL_SETORAN[d.jenis]}
          </th>
        </Kembar>
        <Kembar>
          <th colSpan={4} className="pb-1.5 font-normal">
            <div className="flex justify-between gap-2 text-left">
              <span>Tanggal: {formatTanggalPanjang(d.tanggal)}</span>
              <span className="text-right">PGL: {d.nama_pgl || "................"}</span>
            </div>
          </th>
        </Kembar>
        <Kembar>
          <th className={`${judul} text-center`}>No</th>
          <th className={`${judul} text-left`}>Nama Motoris</th>
          <th className={`${judul} text-right`}>Nominal Penjualan</th>
          <th className={`${judul} text-left`}>Keterangan</th>
        </Kembar>
      </thead>
      <tbody>
        {d.baris.map((b) => (
          <Kembar key={b.karyawan_id}>
            <td className={`${isi} text-center tabular-nums`}>{b.no}</td>
            <td className={`${isi} break-words`}>{b.nama}</td>
            <td className={`${isi} text-right whitespace-nowrap tabular-nums`}>{formatRupiah(b.nominal)}</td>
            <td className={`${isi} break-words`}>{keteranganSetoran(b, d.jenis)}</td>
          </Kembar>
        ))}
        <Kembar>
          <td colSpan={4} className="p-0 align-top">
            <Ringkasan d={d} />
          </td>
        </Kembar>
      </tbody>
    </table>
  );
}
