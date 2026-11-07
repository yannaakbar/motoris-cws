import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { RingkasCek } from "@/lib/validasi/cek-outlet";
import { BadgeStatusCek } from "./badge-status-cek";

const fmtTanggal = new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatTanggalRencana(t: string): string {
  return fmtTanggal.format(new Date(`${t}T00:00:00Z`));
}

/** Rincian per status: "3 sudah dicek · 1 tutup · 0 tidak ditemukan". */
export function RincianStatus({ sudah, tutup, hilang }: { sudah: number; tutup: number; hilang: number }) {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <span className="size-2 rounded-full bg-success" aria-hidden /> {sudah} sudah dicek
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2 rounded-full bg-warning" aria-hidden /> {tutup} tutup
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2 rounded-full bg-destructive" aria-hidden /> {hilang} tidak ditemukan
      </span>
    </p>
  );
}

export function KartuDaftarCek({ cek }: { cek: RingkasCek }) {
  const persen = cek.total > 0 ? Math.floor((cek.dikunjungi / cek.total) * 100) : 0;
  return (
    <Link
      href={`/admin/cek-outlet/${cek.id}`}
      className="block rounded-lg border bg-card p-4 transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{cek.nama}</p>
          <p className="text-sm text-muted-foreground">{formatTanggalRencana(cek.tanggal_rencana)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <BadgeStatusCek status={cek.status} />
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </div>
      </div>
      <div className="mt-3 space-y-1.5">
        <div className="flex items-baseline justify-between text-sm">
          <span>
            <span className="font-semibold tabular-nums">{cek.dikunjungi}</span> dari{" "}
            <span className="tabular-nums">{cek.total}</span> sudah dikunjungi
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">{persen}%</span>
        </div>
        <Progress value={persen} aria-label={`Progres ${cek.nama}`} />
        <RincianStatus sudah={cek.sudah_dicek} tutup={cek.tutup} hilang={cek.tidak_ditemukan} />
      </div>
    </Link>
  );
}
