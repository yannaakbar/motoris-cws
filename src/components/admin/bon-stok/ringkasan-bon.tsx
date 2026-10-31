import { Card, CardContent } from "@/components/ui/card";
import type { BarisMotorisBon } from "@/lib/validasi/bon-stok";

type Props = { motorisAktif: BarisMotorisBon[]; punyaBon: string[] };

/** Jumlah motoris aktif yang sudah/belum punya bon awal pada tanggal terpilih. */
export function RingkasanBon({ motorisAktif, punyaBon }: Props) {
  const sudah = new Set(punyaBon);
  const belum = motorisAktif.filter((m) => !sudah.has(m.id));
  const jumlahSudah = motorisAktif.length - belum.length;

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Card className="py-4">
        <CardContent className="px-4">
          <p className="text-sm text-muted-foreground">Motoris aktif</p>
          <p className="text-2xl font-semibold tabular-nums">{motorisAktif.length}</p>
        </CardContent>
      </Card>
      <Card className="py-4">
        <CardContent className="px-4">
          <p className="text-sm text-muted-foreground">Sudah punya bon awal</p>
          <p className="text-2xl font-semibold text-success tabular-nums">{jumlahSudah}</p>
        </CardContent>
      </Card>
      <Card className="py-4">
        <CardContent className="px-4">
          <p className="text-sm text-muted-foreground">Belum punya bon awal</p>
          <p className={`text-2xl font-semibold tabular-nums ${belum.length ? "text-warning" : ""}`}>{belum.length}</p>
          {belum.length > 0 && (
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={belum.map((m) => m.nama).join(", ")}>
              {belum.map((m) => m.nama).join(", ")}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
