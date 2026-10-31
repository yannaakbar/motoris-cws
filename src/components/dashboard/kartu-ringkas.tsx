import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = {
  judul: string;
  ikon: LucideIcon;
  /** null → "Belum ada data". */
  nilai: ReactNode | null;
  keterangan?: ReactNode;
};

// Kartu ringkasan dashboard (gaya shadcn-admin: judul kecil + ikon, angka besar, keterangan).
export function KartuRingkas({ judul, ikon: Ikon, nilai, keterangan }: Props) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-4">
        <CardTitle className="text-sm font-medium">{judul}</CardTitle>
        <Ikon className="size-4 text-muted-foreground" aria-hidden />
      </CardHeader>
      <CardContent className="px-4">
        {nilai == null ? (
          <p className="text-sm text-muted-foreground">Belum ada data</p>
        ) : (
          <div className="text-xl font-semibold tabular-nums">{nilai}</div>
        )}
        {keterangan && <p className="mt-0.5 text-xs text-muted-foreground">{keterangan}</p>}
      </CardContent>
    </Card>
  );
}
