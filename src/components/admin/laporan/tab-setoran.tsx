"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Lock, LockOpen, Printer } from "lucide-react";
import { toast } from "sonner";
import { bukaKunciRekap, cetakSetoran, pratinjauSetoran } from "@/app/admin/laporan/actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { RingkasanSetoran } from "@/components/laporan/ringkasan-setoran";
import { keteranganSetoran } from "@/lib/laporan/setoran";
import { cn } from "@/lib/utils";
import {
  JUDUL_SETORAN,
  PECAHAN,
  PESAN_REKAP_BERUBAH,
  labelPecahan,
  lembarTampilan,
  type DataSetoran,
  type InfoSetoran,
  type InputSetoran,
  type JenisSetoran,
} from "@/lib/validasi/laporan";

type Props = {
  tanggal: string;
  jenis: JenisSetoran;
  info: InfoSetoran;
  awal: DataSetoran | null;
  galatAwal: string | null;
};

const formatWaktu = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Jakarta",
});

/** Input Rupiah: hanya digit, maks 13 digit. "" = 0. */
function angka(s: string): number {
  return s === "" ? 0 : Number(s);
}

export function TabSetoran({ tanggal, jenis, info, awal, galatAwal }: Props) {
  const router = useRouter();
  const [logam, setLogam] = useState("");
  const [pecahan, setPecahan] = useState<Record<string, string>>({ "100000": "", "50000": "" });
  const [data, setData] = useState<DataSetoran | null>(awal);
  const [galat, setGalat] = useState<string | null>(galatAwal);
  const [memuat, setMemuat] = useState(false);
  const [sedangCetak, mulaiCetak] = useTransition();
  const [dialogBuka, setDialogBuka] = useState(false);
  const [alasan, setAlasan] = useState("");
  const [sedangBuka, mulaiBuka] = useTransition();
  const urutan = useRef(0);

  const input: InputSetoran = {
    tanggal,
    jenis,
    uang_logam: angka(logam),
    pecahan: { "100000": angka(pecahan["100000"]), "50000": angka(pecahan["50000"]) },
  };
  const kunciInput = JSON.stringify(input);

  // Pratinjau angka resmi dari server (debounce) setiap input berubah.
  useEffect(() => {
    const no = ++urutan.current;
    const t = setTimeout(async () => {
      setMemuat(true);
      const hasil = await pratinjauSetoran(JSON.parse(kunciInput) as InputSetoran);
      if (no !== urutan.current) return;
      setMemuat(false);
      if (hasil.ok) {
        setData(hasil.data);
        setGalat(null);
      } else {
        setGalat(hasil.pesan);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [kunciInput]);

  const terkunci = info.kunci?.terkunci ?? false;
  const riwayatJenis = info.riwayat.filter((r) => r.jenis === jenis);

  function cetak() {
    // Jendela dibuka saat klik (agar tidak diblokir), alamatnya diisi setelah server menyimpan.
    const jendela = window.open("", "_blank");
    mulaiCetak(async () => {
      const hasil = await cetakSetoran(input);
      if (!hasil.ok) {
        jendela?.close();
        toast.error(hasil.pesan);
        return;
      }
      const url = `/cetak/setoran/${hasil.data.id}?cetak=1`;
      if (jendela) jendela.location.href = url;
      else router.push(url);
      toast.success(jenis === "rokok" ? "Setoran dicetak. Rekap motoris tanggal ini terkunci." : "Setoran kopi dicetak.");
      router.refresh();
    });
  }

  function bukaKunci() {
    mulaiBuka(async () => {
      const hasil = await bukaKunciRekap({ tanggal, alasan });
      if (!hasil.ok) {
        toast.error(hasil.pesan);
        return;
      }
      toast.success(hasil.pesan);
      setDialogBuka(false);
      setAlasan("");
      router.refresh();
    });
  }

  const selisih = data?.selisih_pecahan ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(["rokok", "kopi"] as const).map((j) => (
          <Button key={j} asChild size="sm" variant={j === jenis ? "default" : "outline"}>
            <Link href={`/admin/laporan?tab=setoran&tanggal=${tanggal}&jenis=${j}`} scroll={false}>
              {j === "rokok" ? "Rokok" : "Kopi"}
            </Link>
          </Button>
        ))}
        <span className="ml-auto flex items-center gap-2 text-sm">
          {terkunci ? (
            <>
              <Badge className="bg-foreground text-background">
                <Lock /> Rekap terkunci
              </Badge>
              <Button size="sm" variant="outline" onClick={() => setDialogBuka(true)}>
                <LockOpen /> Buka kunci
              </Button>
            </>
          ) : (
            <Badge variant="outline">Rekap belum terkunci</Badge>
          )}
        </span>
      </div>

      {info.rokok_berubah && (
        <Alert className="border-warning">
          <AlertTriangle className="text-warning" />
          <AlertTitle>{PESAN_REKAP_BERUBAH}</AlertTitle>
          <AlertDescription>Rekap tanggal ini dikoreksi atau ditambah admin setelah setoran rokok terakhir dicetak.</AlertDescription>
        </Alert>
      )}
      {!terkunci && info.kunci?.dibuka_pada && (
        <p className="text-xs text-muted-foreground">
          Kunci dibuka {formatWaktu.format(new Date(info.kunci.dibuka_pada))} — alasan: {info.kunci.alasan_buka}. Cetak ulang setoran rokok untuk mengunci lagi.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {JUDUL_SETORAN[jenis]} · {formatTanggal(tanggal)}
            </CardTitle>
            <p className="text-sm text-muted-foreground">PGL: {data?.nama_pgl || "— (isi di Setting → Umum)"}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {galat && (
              <Alert variant="destructive">
                <AlertDescription>{galat}</AlertDescription>
              </Alert>
            )}
            {data && (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">No</TableHead>
                        <TableHead>Nama motoris</TableHead>
                        <TableHead className="text-right">Nominal penjualan</TableHead>
                        <TableHead>Keterangan</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.baris.map((b) => (
                        <TableRow key={b.karyawan_id}>
                          <TableCell>{b.no}</TableCell>
                          <TableCell>{b.nama}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatRupiah(b.nominal)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{keteranganSetoran(b, jenis)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <RingkasanSetoran data={data} />
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rincian tunai</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="uang-logam">Uang logam (Rp)</Label>
                <Input
                  id="uang-logam"
                  inputMode="numeric"
                  value={logam}
                  onChange={(e) => setLogam(e.target.value.replace(/\D/g, "").slice(0, 13))}
                  placeholder="0"
                />
              </div>
              {PECAHAN.map((n) => {
                const rp = angka(pecahan[String(n)]);
                const bukanKelipatan = rp % n !== 0;
                return (
                  <div key={n} className="space-y-1.5">
                    <Label htmlFor={`pecahan-${n}`}>Pecahan {labelPecahan(n)} (total Rp)</Label>
                    <Input
                      id={`pecahan-${n}`}
                      inputMode="numeric"
                      value={pecahan[String(n)]}
                      aria-invalid={bukanKelipatan || undefined}
                      onChange={(e) => setPecahan({ ...pecahan, [String(n)]: e.target.value.replace(/\D/g, "").slice(0, 13) })}
                      placeholder="0"
                    />
                    <p className={cn("text-xs", bukanKelipatan ? "text-destructive" : "text-muted-foreground")}>
                      {bukanKelipatan ? `Harus kelipatan ${labelPecahan(n)}` : `${lembarTampilan(rp, n)} lembar`}
                    </p>
                  </div>
                );
              })}
              {data && selisih !== 0 && (
                <Alert className="border-warning">
                  <AlertTriangle className="text-warning" />
                  <AlertDescription>
                    Σ pecahan ({formatRupiah(data.total_pecahan)}) ≠ Uang Kertas ({formatRupiah(data.uang_kertas)}). Selisih {formatRupiah(selisih)}.
                  </AlertDescription>
                </Alert>
              )}
              <Button className="w-full" onClick={cetak} disabled={sedangCetak || memuat || !!galat || !data}>
                {sedangCetak ? <Loader2 className="animate-spin" /> : <Printer />}
                {terkunci && jenis === "rokok" ? "Cetak ulang" : "Cetak"}
              </Button>
              <p className="text-xs text-muted-foreground">
                {jenis === "rokok"
                  ? "Cetak menghitung ulang dari rekap dan mengunci rekap motoris tanggal ini (koreksi tetap lewat admin)."
                  : "Cetak setoran kopi tidak mengunci rekap."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Riwayat cetak</CardTitle>
            </CardHeader>
            <CardContent>
              {riwayatJenis.length ? (
                <ul className="space-y-2 text-sm">
                  {riwayatJenis.map((r) => (
                    <li key={r.id} className="flex items-start justify-between gap-2 border-b pb-2 last:border-0 last:pb-0">
                      <div>
                        <div className="font-medium">{formatWaktu.format(new Date(r.dicetak_pada))}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.dicetak_oleh ?? "—"} · Net {formatRupiah(r.net_setoran)}
                        </div>
                        {r.berubah && <div className="text-xs font-medium text-warning">Rekap berubah setelah dicetak</div>}
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/cetak/setoran/${r.id}`} target="_blank">
                          Lihat cetakan lama
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Belum pernah dicetak.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={dialogBuka} onOpenChange={setDialogBuka}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buka kunci rekap {formatTanggal(tanggal)}</DialogTitle>
            <DialogDescription>Motoris bisa mengubah rekap hari itu lagi. Cetak ulang setoran rokok untuk mengunci kembali.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="alasan-buka">Alasan</Label>
            <Textarea id="alasan-buka" value={alasan} onChange={(e) => setAlasan(e.target.value)} maxLength={200} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogBuka(false)}>
              Batal
            </Button>
            <Button onClick={bukaKunci} disabled={sedangBuka || alasan.trim().length < 3}>
              {sedangBuka && <Loader2 className="animate-spin" />}
              Buka kunci
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
