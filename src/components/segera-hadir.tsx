import { Construction } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function SegeraHadir({ judul, keterangan }: { judul: string; keterangan?: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{judul}</h1>
      <Card>
        <CardHeader className="flex flex-row items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
            <Construction className="size-5" />
          </span>
          <div className="space-y-1">
            <CardTitle>Segera hadir</CardTitle>
            <CardDescription>
              {keterangan ?? "Halaman ini sedang dibuat dan akan tersedia pada pembaruan berikutnya."}
            </CardDescription>
          </div>
        </CardHeader>
      </Card>
    </div>
  );
}
