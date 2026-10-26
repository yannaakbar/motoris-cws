import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Dashboard Admin" };

export default async function DashboardAdmin() {
  const sesi = await wajibPeran("admin");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Selamat datang, {sesi.nama}</CardTitle>
        <CardDescription>Dashboard admin</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Login dan sesi sudah aktif. Kartu ringkasan dan tabel achievement (modul 4.3) menyusul.
      </CardContent>
    </Card>
  );
}
