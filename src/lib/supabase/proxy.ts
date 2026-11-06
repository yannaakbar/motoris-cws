import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import {
  BERANDA,
  PARAM_TUJUAN,
  PATH_GANTI_PASSWORD,
  PATH_LOGIN,
  pathTujuanAman,
  type HasilCekSesi,
} from "@/lib/auth/konstanta";

/**
 * Dijalankan di setiap request halaman:
 * 1. Menyegarkan token Supabase (cookie).
 * 2. Memeriksa sesi aplikasi (satu sesi per user, 8 jam) lewat public.cek_sesi().
 * 3. Mengarahkan sesuai role dan kewajiban ganti password.
 * Server Component tetap memeriksa ulang role (lihat lib/auth/sesi.ts).
 */
export async function perbaruiSesi(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const path = request.nextUrl.pathname;
  const diHalamanLogin = path === PATH_LOGIN;

  // Ke /login: bawa halaman yang diminta (GET) agar setelah login kembali ke sana.
  const kembali =
    request.method === "GET" ? pathTujuanAman(path + request.nextUrl.search) : null;

  const alihkan = (tujuan: string, alasan?: string, tujuanSetelahLogin?: string | null) => {
    const url = request.nextUrl.clone();
    url.pathname = tujuan;
    url.search = "";
    if (alasan) url.searchParams.set("alasan", alasan);
    if (tujuanSetelahLogin) url.searchParams.set(PARAM_TUJUAN, tujuanSetelahLogin);
    const redirect = NextResponse.redirect(url);
    // Bawa cookie hasil refresh/sign-out agar tidak hilang saat redirect.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  // Jangan sisipkan kode apa pun di antara createServerClient dan getClaims.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  // Server Action (POST dengan header Next-Action): klien mengharapkan respons RSC.
  // Redirect ke /login atau 503 teks di sini membuat klien melempar
  // "An unexpected response was received from the server". Token tetap disegarkan
  // di atas; sesi & peran diperiksa di dalam action (cekPeranAksi / wajibPeran).
  if (request.method === "POST" && request.headers.has("next-action")) {
    return response;
  }

  if (!userId) {
    return diHalamanLogin ? response : alihkan(PATH_LOGIN, undefined, kembali);
  }

  const { data: sesi, error } = await supabase.rpc("cek_sesi").single<HasilCekSesi>();

  if (error) {
    // Gangguan jaringan/database: jangan logout user, minta muat ulang.
    return new NextResponse("Gagal memeriksa sesi. Muat ulang halaman ini.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  if (!sesi || !sesi.valid || !sesi.role) {
    await supabase.auth.signOut({ scope: "local" });
    return diHalamanLogin ? response : alihkan(PATH_LOGIN, sesi?.alasan ?? "tidak_ada", kembali);
  }

  const beranda = BERANDA[sesi.role];

  if (sesi.wajib_ganti_password && path !== PATH_GANTI_PASSWORD) {
    return alihkan(PATH_GANTI_PASSWORD);
  }
  if (diHalamanLogin || path === "/") {
    return alihkan(beranda);
  }
  // /cetak = halaman cetak laporan admin (tanpa sidebar).
  if ((path.startsWith("/admin") || path.startsWith("/cetak")) && sesi.role !== "admin") {
    return alihkan(beranda);
  }
  if (path.startsWith("/motoris") && sesi.role !== "motoris") {
    return alihkan(beranda);
  }

  return response;
}
