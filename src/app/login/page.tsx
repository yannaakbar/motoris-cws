import type { Metadata } from "next";
import { KerangkaAuth } from "@/components/kerangka-auth";
import { PESAN_ALASAN } from "@/lib/auth/konstanta";
import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Login" };

export default async function HalamanLogin({
  searchParams,
}: {
  searchParams: Promise<{ alasan?: string | string[] }>;
}) {
  const { alasan } = await searchParams;
  const kunci = Array.isArray(alasan) ? alasan[0] : alasan;
  const info = kunci ? (PESAN_ALASAN[kunci] ?? null) : null;

  return (
    <KerangkaAuth judul="Masuk" deskripsi="Gunakan email dan password akun Anda.">
      <FormLogin info={info} />
    </KerangkaAuth>
  );
}
