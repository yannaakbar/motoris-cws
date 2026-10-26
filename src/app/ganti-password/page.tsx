import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Ganti password</CardTitle>
          <CardDescription>
            {wajib
              ? `Halo ${sesi.nama}, demi keamanan ganti password sementara Anda sebelum melanjutkan.`
              : "Masukkan password lama dan password baru Anda."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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
        </CardContent>
      </Card>
    </main>
  );
}
