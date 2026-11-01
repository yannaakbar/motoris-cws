"use client";

import { useState, useTransition } from "react";
import { CalendarRange, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { simpanPeriodeGaji } from "@/app/admin/slip-gaji/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPeriode, formatTanggal } from "@/lib/format";
import type { InfoPeriodeGaji } from "@/lib/validasi/slip";

type Form = { tgl_mulai: string; tgl_selesai: string; tanggal_bayar: string; hk_otomatis: boolean; hk_target: string };

export function KartuPeriodeGaji({ periode }: { periode: InfoPeriodeGaji }) {
  const [form, setForm] = useState<Form | null>(null);
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [sedangProses, mulai] = useTransition();
  const { jumlah } = periode;
  const terkunci = jumlah.final + jumlah.dibayar > 0;

  function buka() {
    setKonfirmasi(false);
    setForm({
      tgl_mulai: periode.tgl_mulai,
      tgl_selesai: periode.tgl_selesai,
      tanggal_bayar: periode.tanggal_bayar,
      hk_otomatis: !periode.hk_target_manual,
      hk_target: String(periode.hk_target),
    });
  }

  function simpan() {
    if (!form) return;
    const hk = form.hk_otomatis ? null : Number(form.hk_target);
    if (hk !== null && (!/^\d{1,2}$/.test(form.hk_target) || hk > 31)) {
      toast.error("HK target harus bilangan bulat 0–31.");
      return;
    }
    if (!form.tgl_mulai || !form.tgl_selesai || !form.tanggal_bayar) {
      toast.error("Tanggal mulai, selesai, dan tanggal bayar wajib diisi.");
      return;
    }
    // Konfirmasi dulu bila ada slip draft yang akan dihitung ulang.
    if (jumlah.draft > 0 && !konfirmasi) {
      setKonfirmasi(true);
      return;
    }
    mulai(async () => {
      const hasil = await simpanPeriodeGaji({
        bulan: periode.bulan,
        tahun: periode.tahun,
        tgl_mulai: form.tgl_mulai,
        tgl_selesai: form.tgl_selesai,
        tanggal_bayar: form.tanggal_bayar,
        hk_target: hk,
      });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        setKonfirmasi(false);
        return;
      }
      toast.success(hasil.pesan);
      setForm(null);
    });
  }

  const data: [string, React.ReactNode][] = [
    ["Rentang", `${formatTanggal(periode.tgl_mulai)} – ${formatTanggal(periode.tgl_selesai)}`],
    ["Tanggal bayar", formatTanggal(periode.tanggal_bayar)],
    [
      "HK target",
      <span key="hk" className="inline-flex items-center gap-1.5">
        {periode.hk_target} hari
        {periode.hk_target_manual && <Badge variant="outline">manual</Badge>}
      </span>,
    ],
  ];

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="size-4" />
            Periode gaji {formatPeriode(periode.bulan, periode.tahun)}
          </CardTitle>
          <CardDescription>
            {periode.tersimpan ? "Tersimpan." : "Default (dibuat otomatis saat generate atau disimpan)."}
            {terkunci && " Terkunci: sudah ada slip final/dibayar."}
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={buka} disabled={terkunci}>
          <Pencil />
          Ubah
        </Button>
      </CardHeader>
      <CardContent className="px-4">
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          {data.map(([label, nilai]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">{nilai}</dd>
            </div>
          ))}
        </dl>
      </CardContent>

      <Dialog open={!!form} onOpenChange={(b) => !b && !sedangProses && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah periode gaji {formatPeriode(periode.bulan, periode.tahun)}</DialogTitle>
            <DialogDescription>Default: tanggal 16 bulan sebelumnya – tanggal 15, dibayar tanggal 30 (Februari 28).</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="pg-mulai">Tanggal mulai</Label>
                  <Input id="pg-mulai" type="date" value={form.tgl_mulai} onChange={(e) => setForm({ ...form, tgl_mulai: e.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="pg-selesai">Tanggal selesai</Label>
                  <Input id="pg-selesai" type="date" value={form.tgl_selesai} onChange={(e) => setForm({ ...form, tgl_selesai: e.target.value })} />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="pg-bayar">Tanggal bayar</Label>
                <Input id="pg-bayar" type="date" value={form.tanggal_bayar} onChange={(e) => setForm({ ...form, tanggal_bayar: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="pg-hk">HK target</Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="pg-hk"
                    inputMode="numeric"
                    className="w-24"
                    value={form.hk_otomatis ? "" : form.hk_target}
                    placeholder="otomatis"
                    disabled={form.hk_otomatis}
                    onChange={(e) => setForm({ ...form, hk_target: e.target.value.replace(/\D/g, "") })}
                  />
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={form.hk_otomatis} onCheckedChange={(c) => setForm({ ...form, hk_otomatis: c === true })} />
                    Otomatis (Senin–Jumat)
                  </label>
                </div>
              </div>
              {konfirmasi && (
                <p className="rounded-md border border-warning px-3 py-2 text-sm">
                  {jumlah.draft} slip draft akan dihitung ulang.
                  {jumlah.hk_manual > 0 && ` ${jumlah.hk_manual} slip punya HK manual: nilainya dipertahankan dan diberi peringatan.`} Tekan simpan
                  sekali lagi untuk melanjutkan.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)} disabled={sedangProses}>
              Batal
            </Button>
            <Button onClick={simpan} disabled={sedangProses}>
              {sedangProses && <Loader2 className="animate-spin" />}
              {konfirmasi ? "Ya, simpan & hitung ulang" : "Simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
