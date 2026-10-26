import { redirect } from "next/navigation";
import { BERANDA, PATH_GANTI_PASSWORD, PATH_LOGIN } from "@/lib/auth/konstanta";
import { ambilSesi } from "@/lib/auth/sesi";

// Proxy biasanya sudah mengarahkan "/"; ini cadangan bila proxy dilewati.
export default async function Beranda() {
  const sesi = await ambilSesi();
  if (!sesi?.valid || !sesi.role) redirect(PATH_LOGIN);
  if (sesi.wajib_ganti_password) redirect(PATH_GANTI_PASSWORD);
  redirect(BERANDA[sesi.role]);
}
