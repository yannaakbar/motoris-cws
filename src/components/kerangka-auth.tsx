import { TandaCws } from "@/components/logo-cws";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Kerangka halaman login & ganti password: logo di atas, kartu dengan garis aksen kuning.
export function KerangkaAuth({
  judul,
  deskripsi,
  children,
}: {
  judul: string;
  deskripsi: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <div className="flex items-center gap-3">
        <TandaCws className="size-11 text-sm" />
        <div className="leading-tight">
          <p className="text-lg font-bold tracking-tight">Motoris CWS</p>
          <p className="text-xs text-muted-foreground">CWS Kuningan · PT Cipta Wahana Sentosa</p>
        </div>
      </div>
      <Card className="w-full max-w-sm overflow-hidden border-t-4 border-t-accent pt-0">
        <CardHeader className="pt-6">
          <CardTitle className="text-xl">{judul}</CardTitle>
          <CardDescription>{deskripsi}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </main>
  );
}
