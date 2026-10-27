import type { Metadata } from "next";
import Link from "next/link";
import { KerangkaAuth } from "@/components/kerangka-auth";
import { Button } from "@/components/ui/button";
import { keluar } from "@/lib/auth/actions";
import { BERANDA } from "@/lib/auth/konstanta";
import { wajibLogin } from "@/lib/auth/sesi";
import { FormGantiPassword } from "./form-ganti-password";

export const metadata: Metadata = { title: "Ganti password" };

export default async function HalamanGantiPassword() {
  const sesi = await wajibLogin();
  const wajib = sesi.wajib_ganti_password;

  return (
    <KerangkaAuth
      judul="Ganti password"
      deskripsi={
        wajib
          ? `Halo ${sesi.nama}, demi keamanan ganti password sementara Anda sebelum melanjutkan.`
          : "Masukkan password lama dan password baru Anda."
      }
    >
      <FormGantiPassword wajib={wajib} />
      <div className="flex items-center justify-between text-sm">
        {!wajib ? (
          <Link href={BERANDA[sesi.role]} className="text-muted-foreground underline-offset-4 hover:underline">
            Kembali
          </Link>
        ) : (
          <span />
        )}
        <form action={keluar}>
          <Button type="submit" variant="ghost" size="sm">
            Keluar
          </Button>
        </form>
      </div>
    </KerangkaAuth>
  );
}
