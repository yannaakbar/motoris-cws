const fmtJam = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" });
const fmtTglJam = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Jakarta",
});
const fmtTglHari = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });

/** Jam WIB; tambah tanggal bila bukan hari yang sama dengan `sekarang`. */
export function jamWib(iso: string, sekarangMs: number): string {
  const t = new Date(iso);
  const samaHari = fmtTglHari.format(t) === fmtTglHari.format(new Date(sekarangMs));
  return (samaHari ? fmtJam.format(t) : fmtTglJam.format(t)).replace(/\./g, ":");
}

/** "baru saja", "5 menit lalu", "2 jam lalu", "dalam 3 jam 10 menit". */
export function waktuRelatif(iso: string, sekarangMs: number): string {
  const selisih = new Date(iso).getTime() - sekarangMs;
  const menit = Math.round(Math.abs(selisih) / 60_000);
  // Selisih < 1 menit (termasuk beda jam server–HP sedikit): anggap "sekarang".
  if (menit < 1) return "baru saja";

  const jam = Math.floor(menit / 60);
  const sisaMenit = menit % 60;
  const hari = Math.floor(jam / 24);
  const teks =
    hari >= 1
      ? `${hari} hari`
      : jam >= 1
        ? sisaMenit > 0 && selisih > 0
          ? `${jam} jam ${sisaMenit} menit`
          : `${jam} jam`
        : `${menit} menit`;
  return selisih < 0 ? `${teks} lalu` : `dalam ${teks}`;
}
