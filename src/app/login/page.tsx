import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Aplikasi Motoris</CardTitle>
          <CardDescription>CWS Kuningan · PT Cipta Wahana Sentosa</CardDescription>
        </CardHeader>
        <CardContent>
          <FormLogin info={info} />
        </CardContent>
      </Card>
    </main>
  );
}
