import { formatRupiah } from "@/lib/format";
import type { DataSetoran, JenisSetoran } from "@/lib/validasi/laporan";

/** Kolom Keterangan cetak setoran. */
export function keteranganSetoran(b: DataSetoran["baris"][number], jenis: JenisSetoran): string {
  if (!b.ada_rekap) return "Belum rekap";
  if (jenis === "kopi") return "";
  const bagian = [];
  if (b.transfer > 0) bagian.push(`Transfer ${formatRupiah(b.transfer)}`);
  if (b.biaya > 0) bagian.push(`Biaya ${formatRupiah(b.biaya)}`);
  return bagian.join(" · ");
}
