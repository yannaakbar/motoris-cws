import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { hariIniJakarta } from "@/lib/format";
import type { createClient } from "@/lib/supabase/server";
import { KOLOM_SLIP, type BarisSlip } from "@/lib/validasi/slip";
import { BUCKET_ASET, BUCKET_SLIP } from "./konstanta";
import { PdfSlip, type GambarPdf } from "./pdf-slip";

type Klien = Awaited<ReturnType<typeof createClient>>;

type SettingSlip = {
  nama_pimpinan: string | null;
  jabatan_pimpinan: string | null;
  gambar_header_path: string | null;
  gambar_footer_path: string | null;
  gambar_ttd_path: string | null;
};

export function pathPdfSlip(slip: Pick<BarisSlip, "id" | "karyawan_id">): string {
  return `${slip.karyawan_id}/${slip.id}.pdf`;
}

// Gambar yang gagal diunduh dilewati (slip tetap terbit tanpa gambar itu).
async function unduhGambar(supabase: Klien, path: string | null): Promise<GambarPdf | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET_ASET).download(path);
  if (error || !data) {
    console.error("[slip] gambar aset gagal diunduh", { path, message: error?.message ?? null });
    return null;
  }
  return { data: Buffer.from(await data.arrayBuffer()), format: data.type === "image/png" || path.endsWith(".png") ? "png" : "jpg" };
}

/** Render PDF slip A5 (sesi admin). null bila slip tidak ditemukan. */
export async function renderPdfSlip(supabase: Klien, id: string): Promise<{ slip: BarisSlip; pdf: Buffer } | null> {
  const [slip, setting] = await Promise.all([
    supabase.from("v_slip_gaji").select(KOLOM_SLIP).eq("id", id).maybeSingle<BarisSlip>(),
    supabase
      .from("setting_umum")
      .select("nama_pimpinan, jabatan_pimpinan, gambar_header_path, gambar_footer_path, gambar_ttd_path")
      .eq("id", 1)
      .maybeSingle<SettingSlip>(),
  ]);
  if (slip.error) throw new Error(slip.error.message);
  if (setting.error) throw new Error(setting.error.message);
  if (!slip.data) return null;

  const st = setting.data;
  const [header, footer, ttd] = await Promise.all([
    unduhGambar(supabase, st?.gambar_header_path ?? null),
    unduhGambar(supabase, st?.gambar_footer_path ?? null),
    unduhGambar(supabase, st?.gambar_ttd_path ?? null),
  ]);
  const pdf = await renderToBuffer(
    <PdfSlip
      data={{
        slip: slip.data,
        namaPimpinan: st?.nama_pimpinan ?? null,
        jabatanPimpinan: st?.jabatan_pimpinan ?? null,
        tglCetak: hariIniJakarta(),
        header,
        footer,
        ttd,
      }}
    />,
  );
  return { slip: slip.data, pdf };
}

/** Buat PDF slip dibayar lalu simpan di bucket private slip-gaji (<karyawan_id>/<slip_id>.pdf). */
export async function simpanPdfSlip(supabase: Klien, id: string): Promise<{ ok: true } | { ok: false; pesan: string }> {
  try {
    const hasil = await renderPdfSlip(supabase, id);
    if (!hasil) return { ok: false, pesan: "Slip tidak ditemukan" };
    if (hasil.slip.status !== "dibayar") return { ok: false, pesan: "PDF hanya dibuat untuk slip yang sudah dibayar" };
    if (hasil.slip.sumber === "migrasi") return { ok: false, pesan: "Slip arsip v1.3 tidak punya PDF" };
    const path = pathPdfSlip(hasil.slip);
    const unggah = await supabase.storage.from(BUCKET_SLIP).upload(path, hasil.pdf, { contentType: "application/pdf", upsert: true });
    if (unggah.error) throw new Error(unggah.error.message);
    const { error } = await supabase.rpc("simpan_pdf_slip", { p_id: id, p_path: path });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    console.error("[slip] PDF gagal dibuat", { id, message: e instanceof Error ? e.message : String(e) });
    return { ok: false, pesan: "PDF gagal dibuat" };
  }
}
