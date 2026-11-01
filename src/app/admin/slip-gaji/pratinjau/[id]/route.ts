import { wajibPeran } from "@/lib/auth/sesi";
import { renderPdfSlip } from "@/lib/slip/buat-pdf";
import { createClient } from "@/lib/supabase/server";
import { skemaIdSlip } from "@/lib/validasi/slip";

// Pratinjau PDF slip (status apa pun) tanpa disimpan. Khusus admin.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await wajibPeran("admin");
  const cek = skemaIdSlip.safeParse((await params).id);
  if (!cek.success) return new Response("Slip tidak valid", { status: 400 });

  const supabase = await createClient();
  const hasil = await renderPdfSlip(supabase, cek.data);
  if (!hasil) return new Response("Slip tidak ditemukan", { status: 404 });
  if (hasil.slip.sumber === "migrasi") return new Response("Slip arsip v1.3 tidak punya PDF", { status: 404 });
  const nama = hasil.slip.nomor_slip.replace(/\//g, "-");
  return new Response(new Uint8Array(hasil.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${nama}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
