import type { Metadata } from "next";
import { KerangkaAuth } from "@/components/kerangka-auth";
import { PESAN_ALASAN, pathTujuanAman } from "@/lib/auth/konstanta";
import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Login" };

export default async function HalamanLogin({
  searchParams,
}: {
  searchParams: Promise<{ alasan?: string | string[]; redirect?: string | string[] }>;
}) {
  const { alasan, redirect } = await searchParams;
  const tujuan = pathTujuanAman(Array.isArray(redirect) ? redirect[0] : redirect);
  const kunci = Array.isArray(alasan) ? alasan[0] : alasan;
  const info = kunci ? (PESAN_ALASAN[kunci] ?? null) : null;

  return (
    <KerangkaAuth judul="Masuk" deskripsi="Gunakan email dan password akun Anda.">
      <FormLogin info={info} tujuan={tujuan} />
    </KerangkaAuth>
  );
}
