import { CalendarOff, CircleCheck } from "lucide-react";

type Motoris = { id: string; nama: string; id_karyawan: string | null };

/** Motoris aktif yang belum mengisi rekap hari ini; Sabtu/Minggu tidak ada rekap (keputusan No. 11). */
export function BelumRekap({ libur, motoris, totalAktif }: { libur: boolean; motoris: Motoris[]; totalAktif: number }) {
  if (libur) {
    return (
      <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <CalendarOff className="size-4" /> Hari libur — rekap tidak diisi pada Sabtu/Minggu.
      </p>
    );
  }
  if (!motoris.length) {
    return (
      <p className="flex items-center gap-2 py-4 text-sm">
        <CircleCheck className="size-4 text-success" /> {totalAktif ? "Semua motoris aktif sudah rekap." : "Belum ada motoris aktif."}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {motoris.length} dari {totalAktif} motoris aktif
      </p>
      <ul className="divide-y">
        {motoris.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
            <span className="truncate">{m.nama}</span>
            <span className="font-mono text-xs text-muted-foreground">{m.id_karyawan}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
