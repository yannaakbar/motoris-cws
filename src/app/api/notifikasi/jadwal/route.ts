import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { GalatKonfigurasiNotifikasi, jalankanNotifikasi } from "@/lib/notifikasi/jadwal";
import { rahasiaCron } from "@/lib/notifikasi/konfigurasi";
import { JENIS_NOTIFIKASI, type JenisNotifikasi } from "@/lib/notifikasi/teks";

// Dipanggil pg_cron + pg_net Supabase (docs/notifikasi_penjadwal.sql), bukan Vercel Cron.
// POST /api/notifikasi/jadwal?jenis=bon_siap|pengingat_rekap|info_kpi
// Header: Authorization: Bearer <CRON_SECRET>. Dikecualikan dari proxy login (src/proxy.ts).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TANPA_CACHE = { "cache-control": "no-store" };

function balas(status: number, isi: Record<string, unknown>) {
  return NextResponse.json(isi, { status, headers: TANPA_CACHE });
}

/** Banding waktu-tetap: hash dulu agar panjang sama. */
function rahasiaCocok(header: string | null, rahasia: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(rahasia).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const rahasia = rahasiaCron();
  if (!rahasia) return balas(503, { ok: false, pesan: "CRON_SECRET belum diisi." });
  if (!rahasiaCocok(request.headers.get("authorization"), rahasia)) {
    return balas(401, { ok: false, pesan: "Tidak berwenang." });
  }

  const jenis = request.nextUrl.searchParams.get("jenis");
  if (!jenis || !(JENIS_NOTIFIKASI as readonly string[]).includes(jenis)) {
    return balas(400, { ok: false, pesan: `jenis harus salah satu: ${JENIS_NOTIFIKASI.join(", ")}` });
  }

  try {
    const hasil = await jalankanNotifikasi(jenis as JenisNotifikasi);
    console.info("[notifikasi] jadwal", hasil);
    return balas(200, { ok: true, ...hasil });
  } catch (e) {
    if (e instanceof GalatKonfigurasiNotifikasi) return balas(503, { ok: false, pesan: e.message });
    console.error("[notifikasi] jadwal gagal", { jenis, message: (e as Error).message });
    return balas(500, { ok: false, pesan: "Gagal mengirim notifikasi." });
  }
}
