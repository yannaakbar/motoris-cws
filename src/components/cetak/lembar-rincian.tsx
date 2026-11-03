import type { BarisRincian, JumlahRincian } from "@/lib/bon-stok/rincian";
import { formatBulat, formatTanggalPanjang } from "@/lib/format";
import { NAMA_DSO } from "@/lib/validasi/laporan";

const formatWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

function SelAngka({ nilai, tebal }: { nilai: number | null | undefined; tebal?: boolean }) {
  return <td className={`border border-black px-1 py-0.5 text-right text-base tabular-nums whitespace-nowrap ${tebal ? "font-bold" : ""}`}>{nilai == null ? "-" : formatBulat(nilai)}</td>;
}

/** Lembar cetak Rincian Bon Rokok. `baris` = produk rokok dengan Total bon > 0, angka dari muatRincianBon. */
export function LembarRincian({ tanggal, baris, jumlah, dicetakPada }: { tanggal: string; baris: BarisRincian[]; jumlah: JumlahRincian | null; dicetakPada: Date }) {
  return (
    <>
      <header className="mb-3 text-center">
        <h1 className="text-lg font-bold uppercase tracking-wide">{NAMA_DSO}</h1>
        <p className="text-base">Rincian Bon Rokok · {formatTanggalPanjang(tanggal)}</p>
      </header>
      {baris.length ? (
        <table className="mb-2 w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-10 border border-black px-1 py-0.5 whitespace-nowrap">No</th>
              <th className="border border-black px-1 py-0.5 text-left whitespace-nowrap">Brand</th>
              <th className="w-20 border border-black px-1 py-0.5 text-right whitespace-nowrap">Bal</th>
              <th className="w-20 border border-black px-1 py-0.5 text-right whitespace-nowrap">Slop</th>
              <th className="w-20 border border-black px-1 py-0.5 text-right whitespace-nowrap">Bks</th>
            </tr>
          </thead>
          <tbody>
            {baris.map((b, i) => (
              <tr key={b.produk_id}>
                <td className="border border-black px-1 py-0.5 text-center text-base tabular-nums">{i + 1}</td>
                <td className="border border-black px-1 py-0.5">{b.label}</td>
                <SelAngka nilai={b.pecah?.bal} />
                <SelAngka nilai={b.pecah?.slop} />
                <SelAngka nilai={b.pecah?.bks} />
              </tr>
            ))}
          </tbody>
          {jumlah && (
            <tfoot>
              <tr>
                <td colSpan={2} className="border border-black bg-neutral-100 px-1 py-0.5 font-bold">
                  Jumlah
                </td>
                <SelAngka nilai={jumlah.pecah?.bal} tebal />
                <SelAngka nilai={jumlah.pecah?.slop} tebal />
                <SelAngka nilai={jumlah.pecah?.bks} tebal />
              </tr>
            </tfoot>
          )}
        </table>
      ) : (
        <p className="mb-2 text-center text-base">Belum ada bon rokok pada tanggal ini.</p>
      )}
      <p className="text-xs text-neutral-600">Dicetak {formatWaktu.format(dicetakPada)}</p>
    </>
  );
}
