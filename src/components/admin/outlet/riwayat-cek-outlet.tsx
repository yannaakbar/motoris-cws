import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type BarisRiwayatCek = {
  id: string;
  status: "belum" | "sudah_dicek" | "tutup" | "tidak_ditemukan";
  catatan_temuan: string | null;
  dicek_pada: string;
  cek_outlet: { nama: string; tanggal_rencana: string } | null;
};

const LABEL: Record<BarisRiwayatCek["status"], { teks: string; kelas: string }> = {
  belum: { teks: "Belum", kelas: "bg-muted text-muted-foreground" },
  sudah_dicek: { teks: "Sudah dicek", kelas: "bg-success text-success-foreground" },
  tutup: { teks: "Tutup", kelas: "bg-warning text-warning-foreground" },
  tidak_ditemukan: { teks: "Tidak ditemukan", kelas: "bg-destructive text-white" },
};

const fmtWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

/** Riwayat cek outlet (diisi modul 4.15 Cek outlet). */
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
              <li key={r.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{r.cek_outlet?.nama ?? "Daftar cek"}</p>
                  <Badge className={LABEL[r.status].kelas}>{LABEL[r.status].teks}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{fmtWaktu.format(new Date(r.dicek_pada))}</p>
                {r.catatan_temuan && <p className="text-sm">{r.catatan_temuan}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
