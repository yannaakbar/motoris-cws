import Link from "next/link";
import { BadgeStatusItem } from "@/components/admin/cek-outlet/badge-status-cek";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatJarak, JARAK_PERINGATAN_M, type RiwayatCek } from "@/lib/validasi/cek-outlet";

export type BarisRiwayatCek = RiwayatCek & { url_foto: string | null };

const fmtWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

/** Riwayat cek outlet (modul 4.15), 50 terbaru, dari riwayat_cek_outlet. */
export function RiwayatCekOutlet({ data, galat }: { data: BarisRiwayatCek[]; galat: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Riwayat cek outlet</CardTitle>
      </CardHeader>
      <CardContent>
        {galat ? (
          <p className="text-sm text-destructive">Riwayat cek gagal dimuat.</p>
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada riwayat cek.</p>
        ) : (
          <ul className="divide-y">
            {data.map((r) => (
              <li key={r.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                {r.url_foto && (
                  <a href={r.url_foto} target="_blank" rel="noreferrer" className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element -- presigned URL R2 berumur pendek */}
                    <img src={r.url_foto} alt="Foto cek" className="size-16 rounded-md border object-cover" />
                  </a>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/admin/cek-outlet/${r.cek.id}`} className="text-sm font-medium underline-offset-4 hover:underline">
                      {r.cek.nama}
                    </Link>
                    <BadgeStatusItem status={r.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {fmtWaktu.format(new Date(r.dicek_pada))}
                    {r.dicek_oleh_nama ? ` · ${r.dicek_oleh_nama}` : ""}
                    {" · "}
                    {r.jarak_m !== null ? (
                      <span className={r.jarak_m > JARAK_PERINGATAN_M ? "font-medium text-foreground" : undefined}>
                        {formatJarak(r.jarak_m)} dari titik outlet
                      </span>
                    ) : (
                      (r.keterangan_gps ?? "Tanpa GPS")
                    )}
                  </p>
                  {r.catatan_temuan && <p className="text-sm whitespace-pre-line">{r.catatan_temuan}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
