import type { NextRequest } from "next/server";
import { perbaruiSesi } from "@/lib/supabase/proxy";

// Next.js 16+: file ini bernama proxy.ts (dulu middleware.ts).
export async function proxy(request: NextRequest) {
  return perbaruiSesi(request);
}

export const config = {
  matcher: [
    // Semua path kecuali aset statis, service worker, dan manifest PWA (harus bisa
    // diambil tanpa login agar "Tambahkan ke layar utama" berfungsi).
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|webmanifest)$).*)",
  ],
};
