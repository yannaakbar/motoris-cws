import "server-only";

export const TIPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Respons file laporan: tidak di-cache (data uang/karyawan). */
export function responFile(isi: Buffer, namaFile: string, tipe: string, inline = false): Response {
  return new Response(new Uint8Array(isi), {
    headers: {
      "Content-Type": tipe,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${namaFile}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export function responGalat(pesan: string, status = 400): Response {
  return new Response(pesan, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
}
