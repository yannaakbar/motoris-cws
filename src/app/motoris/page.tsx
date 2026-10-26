import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { wajibPeran } from "@/lib/auth/sesi";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardMotoris() {
  const sesi = await wajibPeran("motoris");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Halo, {sesi.nama}</CardTitle>
        <CardDescription>Dashboard motoris</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Login dan sesi sudah aktif. Rekap harian (modul 4.4) dan achievement (modul 4.2) menyusul.
      </CardContent>
    </Card>
  );
}
