import Link from "next/link";
import { Camera, ChevronLeft, ChevronRight, MapPin, MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type BarisOutlet, type HalamanOutlet } from "@/lib/validasi/outlet";
import { BadgeStatusOutlet } from "./badge-status-outlet";

function Gps({ o }: { o: BarisOutlet }) {
  return o.lat !== null ? (
    <MapPin className="size-4 text-success" aria-label="Ada titik GPS" />
  ) : (
    <MapPinOff className="size-4 text-muted-foreground" aria-label="Belum ada titik GPS" />
  );
}

function Foto({ o }: { o: BarisOutlet }) {
  return o.ada_foto ? (
    <Camera className="size-4 text-success" aria-label="Ada foto" />
  ) : (
    <Camera className="size-4 text-muted-foreground/50" aria-label="Belum ada foto" />
  );
}

/** Tabel (desktop) + kartu (HP), paginasi di server. */
export function TabelOutlet({
  data,
  hal,
  perHal,
  urlHal,
}: {
  data: HalamanOutlet;
  hal: number;
  perHal: number;
  urlHal: (hal: number) => string;
}) {
  const jumlahHal = Math.max(1, Math.ceil(data.total / perHal));
  const awal = data.total === 0 ? 0 : (hal - 1) * perHal + 1;
  const akhir = Math.min(hal * perHal, data.total);

  if (data.baris.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        {data.total === 0 ? "Tidak ada outlet yang cocok dengan filter." : "Halaman ini kosong."}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="hidden overflow-hidden rounded-lg border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-32">Kode</TableHead>
              <TableHead>Nama outlet</TableHead>
              <TableHead>Zona / Sektor</TableHead>
              <TableHead>Alamat</TableHead>
              <TableHead className="w-12 text-center">GPS</TableHead>
              <TableHead className="w-12 text-center">Foto</TableHead>
              <TableHead className="w-24">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.baris.map((o) => (
              <TableRow key={o.id} className="relative">
                <TableCell className="font-mono text-xs">{o.kode_outlet ?? "—"}</TableCell>
                <TableCell className="font-medium">
                  <Link href={`/admin/outlet/${o.id}`} className="after:absolute after:inset-0 hover:underline">
                    {o.nama_outlet}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {[o.zona, o.sektor].filter(Boolean).join(" / ") || "—"}
                </TableCell>
                <TableCell className="max-w-72 truncate text-muted-foreground" title={o.alamat_outlet ?? undefined}>
                  {o.alamat_outlet ?? "—"}
                </TableCell>
                <TableCell>
                  <div className="flex justify-center">
                    <Gps o={o} />
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex justify-center">
                    <Foto o={o} />
                  </div>
                </TableCell>
                <TableCell>
                  <BadgeStatusOutlet status={o.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="space-y-2 md:hidden">
        {data.baris.map((o) => (
          <li key={o.id}>
            <Link href={`/admin/outlet/${o.id}`} className="block min-h-11 rounded-lg border p-3 active:bg-muted">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{o.nama_outlet}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[o.kode_outlet, o.zona, o.sektor].filter(Boolean).join(" · ") || "—"}
                  </p>
                </div>
                <BadgeStatusOutlet status={o.status} />
              </div>
              {o.alamat_outlet && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{o.alamat_outlet}</p>}
              <div className="mt-2 flex gap-3">
                <Gps o={o} />
                <Foto o={o} />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground tabular-nums">
          {awal.toLocaleString("id-ID")}–{akhir.toLocaleString("id-ID")} dari {data.total.toLocaleString("id-ID")}
        </p>
        <div className="flex items-center gap-1">
          {hal > 1 ? (
            <Button asChild variant="outline" size="icon" className="size-11 md:size-9">
              <Link href={urlHal(hal - 1)} scroll={false} aria-label="Halaman sebelumnya">
                <ChevronLeft />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="icon" className="size-11 md:size-9" disabled aria-label="Halaman sebelumnya">
              <ChevronLeft />
            </Button>
          )}
          <span className="px-2 tabular-nums">
            {hal} / {jumlahHal}
          </span>
          {hal < jumlahHal ? (
            <Button asChild variant="outline" size="icon" className="size-11 md:size-9">
              <Link href={urlHal(hal + 1)} scroll={false} aria-label="Halaman berikutnya">
                <ChevronRight />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="icon" className="size-11 md:size-9" disabled aria-label="Halaman berikutnya">
              <ChevronRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
