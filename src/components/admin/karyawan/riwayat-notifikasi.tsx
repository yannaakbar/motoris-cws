import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatTanggal } from "@/lib/format";
import { LABEL_JENIS, type JenisNotifikasi } from "@/lib/notifikasi/teks";

const formatWaktu = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Jakarta",
});

export type BarisNotifikasiTerkirim = {
  id: string;
  jenis: JenisNotifikasi;
  tanggal: string;
  terkirim_pada: string;
  nama: string;
};

/** 50 notifikasi terjadwal terakhir (notifikasi uji tidak dicatat). */
export function RiwayatNotifikasi({ data, galat }: { data: BarisNotifikasiTerkirim[]; galat?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Notifikasi terkirim</CardTitle>
        <CardDescription>
          50 notifikasi terjadwal terakhir yang diterima minimal satu perangkat motoris. Notifikasi uji tidak dicatat.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {galat ? (
          <p className="text-sm text-destructive">Riwayat notifikasi gagal dimuat.</p>
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada notifikasi terkirim.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu kirim</TableHead>
                  <TableHead>Motoris</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Untuk tanggal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((n) => (
                  <TableRow key={n.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatWaktu.format(new Date(n.terkirim_pada))}
                    </TableCell>
                    <TableCell>{n.nama}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{LABEL_JENIS[n.jenis] ?? n.jenis}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{formatTanggal(n.tanggal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
