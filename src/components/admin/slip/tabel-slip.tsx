"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Download,
  Eye,
  FileText,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Sparkles,
  Stamp,
  Trash2,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import {
  batalFinal,
  batalSlipDibayar,
  buatUlangPdf,
  finalkanSlip,
  generateSlip,
  hapusSlip,
  tandaiSlipDibayar,
  ubahSlipDraft,
  unduhPdfSlip,
} from "@/app/admin/slip-gaji/actions";
import { RincianSlip } from "@/components/slip/rincian-slip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatPeriode, formatRupiah, formatTanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LABEL_STATUS_SLIP, type BarisSlip, type InfoPeriodeGaji, type StatusSlip } from "@/lib/validasi/slip";

export type MotorisSlip = { id: string; id_karyawan: string | null; nama: string; status: "aktif" | "nonaktif" };

type Props = {
  bulan: number;
  tahun: number;
  periode: InfoPeriodeGaji;
  baris: BarisSlip[];
  motoris: MotorisSlip[];
  adaParameter: boolean;
  hariIni: string;
};

type FormDraft = { hk_target: string; hk_target_otomatis: boolean; hk_aktual: string; hk_aktual_otomatis: boolean; pph21: string };

type Dialog =
  | { jenis: "rincian"; slip: BarisSlip }
  | { jenis: "ubah"; slip: BarisSlip; form: FormDraft }
  | { jenis: "bayar"; tanggal: string }
  | { jenis: "batal_final" | "batal_bayar" | "hapus"; slip: BarisSlip; alasan: string };

const SEMUA = "semua";

const KELAS_STATUS: Record<StatusSlip, string> = {
  draft: "",
  final: "bg-primary text-primary-foreground",
  dibayar: "bg-success text-success-foreground",
};

export function TabelSlip({ bulan, tahun, periode, baris, motoris, adaParameter, hariIni }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [target, setTarget] = useState<string>(SEMUA);
  const [dipilih, setDipilih] = useState<Set<string>>(new Set());
  const [sedangProses, mulai] = useTransition();

  const sudahAda = useMemo(() => new Set(baris.map((b) => b.karyawan_id)), [baris]);
  const pilihan = baris.filter((b) => dipilih.has(b.id) && b.sumber !== "migrasi");
  const pilihanDraft = pilihan.filter((b) => b.status === "draft");
  const pilihanFinal = pilihan.filter((b) => b.status === "final");
  const jumlahStatus = (s: StatusSlip) => baris.filter((b) => b.status === s);
  const total = (daftar: BarisSlip[]) => daftar.reduce((n, b) => n + Number(b.diterima), 0);
  const terhitung = baris.filter((b) => b.status !== "draft");
  const pesertaAktif = motoris.filter((m) => m.status === "aktif");
  const belumAda = pesertaAktif.filter((m) => !sudahAda.has(m.id));

  function ubahPilih(id: string, centang: boolean) {
    setDipilih((s) => {
      const baru = new Set(s);
      if (centang) baru.add(id);
      else baru.delete(id);
      return baru;
    });
  }

  function jalankan(aksi: () => Promise<{ ok: boolean; pesan: string }>, sesudah?: () => void) {
    mulai(async () => {
      const hasil = await aksi();
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      sesudah?.();
    });
  }

  function generate() {
    mulai(async () => {
      const hasil = await generateSlip({ bulan, tahun, karyawan_id: target === SEMUA ? null : target });
      if (!hasil.ok) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      toast.success(hasil.pesan);
      if (hasil.peringatan?.length) toast.warning(hasil.peringatan.join("\n"), { duration: 15000 });
    });
  }

  function unduh(id: string) {
    mulai(async () => {
      const hasil = await unduhPdfSlip(id);
      if (!hasil.ok || !hasil.url) {
        toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      window.location.href = hasil.url;
    });
  }

  function bukaUbah(slip: BarisSlip) {
    setDialog({
      jenis: "ubah",
      slip,
      form: {
        hk_target: String(slip.hk_target),
        hk_target_otomatis: !slip.hk_target_manual,
        hk_aktual: String(slip.hk_aktual),
        hk_aktual_otomatis: !slip.hk_aktual_manual,
        pph21: String(slip.pph21),
      },
    });
  }

  function simpanDialog() {
    if (!dialog || dialog.jenis === "rincian") return;
    if (dialog.jenis === "ubah") {
      const f = dialog.form;
      const hk = (teks: string, otomatis: boolean) => (otomatis ? null : /^\d{1,2}$/.test(teks) && Number(teks) <= 31 ? Number(teks) : NaN);
      const hkTarget = hk(f.hk_target, f.hk_target_otomatis);
      const hkAktual = hk(f.hk_aktual, f.hk_aktual_otomatis);
      if (Number.isNaN(hkTarget) || Number.isNaN(hkAktual)) {
        toast.error("HK harus bilangan bulat 0–31.");
        return;
      }
      if (!/^\d{1,13}$/.test(f.pph21)) {
        toast.error("PPh 21 harus Rupiah bulat ≥ 0.");
        return;
      }
      jalankan(
        () => ubahSlipDraft({ id: dialog.slip.id, hk_target: hkTarget, hk_aktual: hkAktual, pph21: Number(f.pph21) }),
        () => setDialog(null),
      );
      return;
    }
    if (dialog.jenis === "bayar") {
      if (!dialog.tanggal || dialog.tanggal > hariIni) {
        toast.error("Tanggal bayar tidak boleh kosong atau di masa depan.");
        return;
      }
      mulai(async () => {
        const hasil = await tandaiSlipDibayar({ ids: pilihanFinal.map((b) => b.id), tanggal: dialog.tanggal });
        if (!hasil.ok) {
          toast.error(hasil.pesan, { duration: 10000 });
          return;
        }
        if (hasil.pdfGagal) toast.warning(hasil.pesan, { duration: 15000 });
        else toast.success(hasil.pesan);
        setDipilih(new Set());
        setDialog(null);
      });
      return;
    }
    if (dialog.alasan.trim().length < 3) {
      toast.error("Alasan wajib diisi (min. 3 karakter).");
      return;
    }
    const input = { id: dialog.slip.id, alasan: dialog.alasan.trim() };
    const aksi = dialog.jenis === "batal_final" ? batalFinal : dialog.jenis === "batal_bayar" ? batalSlipDibayar : hapusSlip;
    jalankan(() => aksi(input), () => setDialog(null));
  }

  function pindahBulan(nilai: string) {
    const [t, b] = nilai.split("-").map(Number);
    if (t && b) router.push(`/admin/slip-gaji?bulan=${b}&tahun=${t}`);
  }

  const semuaDipilih = baris.length > 0 && baris.every((b) => dipilih.has(b.id));
  const tanggalBayarDefault = periode.tanggal_bayar <= hariIni ? periode.tanggal_bayar : hariIni;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="bulan-slip" className="text-sm text-muted-foreground">
          Bulan slip
        </Label>
        <Input
          id="bulan-slip"
          type="month"
          className="h-9 w-44"
          value={`${tahun}-${String(bulan).padStart(2, "0")}`}
          onChange={(e) => pindahBulan(e.target.value)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total diterima (final + dibayar)</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <div className="text-2xl font-semibold tabular-nums">{formatRupiah(total(terhitung))}</div>
            {jumlahStatus("draft").length > 0 && (
              <div className="text-sm text-muted-foreground">+{jumlahStatus("draft").length} slip draft belum dihitung</div>
            )}
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Status slip</CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-sm">
            <span className="text-2xl font-semibold tabular-nums">{baris.length}</span> slip · {jumlahStatus("draft").length} draft ·{" "}
            {jumlahStatus("final").length} final · {jumlahStatus("dibayar").length} dibayar
          </CardContent>
        </Card>
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Motoris aktif tanpa slip</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <div className="text-2xl font-semibold tabular-nums">{belumAda.length}</div>
            <div className="truncate text-sm text-muted-foreground">{belumAda.map((m) => m.nama).join(", ") || "Semua sudah punya slip"}</div>
          </CardContent>
        </Card>
      </div>

      {!adaParameter && (
        <p className="flex items-center gap-2 rounded-md border border-destructive px-3 py-2 text-sm">
          <TriangleAlert className="size-4 shrink-0 text-destructive" />
          Parameter gaji untuk slip {formatPeriode(bulan, tahun)} belum ada. Isi di Setting → Parameter gaji.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Select value={target} onValueChange={setTarget}>
          <SelectTrigger className="h-9! w-56" aria-label="Motoris yang digenerate">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua motoris</SelectItem>
            {motoris.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.nama}
                {m.id_karyawan ? ` · ${m.id_karyawan}` : ""}
                {m.status === "nonaktif" ? " · nonaktif" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="h-9" onClick={generate} disabled={sedangProses || !adaParameter}>
          {sedangProses && !dialog ? <Loader2 className="animate-spin" /> : <Sparkles />}
          Generate
        </Button>
        <div className="flex-1" />
        <Button
          variant="outline"
          className="h-9"
          onClick={() => jalankan(() => finalkanSlip({ ids: pilihanDraft.map((b) => b.id) }), () => setDipilih(new Set()))}
          disabled={sedangProses || !pilihanDraft.length}
        >
          <Stamp />
          Finalkan{pilihanDraft.length ? ` (${pilihanDraft.length})` : ""}
        </Button>
        <Button
          variant="outline"
          className="h-9"
          onClick={() => setDialog({ jenis: "bayar", tanggal: tanggalBayarDefault })}
          disabled={sedangProses || !pilihanFinal.length}
        >
          <BadgeCheck />
          Tandai dibayar{pilihanFinal.length ? ` (${pilihanFinal.length})` : ""}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Pilih semua slip"
                  checked={semuaDipilih}
                  onCheckedChange={(c) => setDipilih(c === true ? new Set(baris.map((b) => b.id)) : new Set())}
                  disabled={!baris.length}
                />
              </TableHead>
              <TableHead>Motoris</TableHead>
              <TableHead className="text-right">HK</TableHead>
              <TableHead className="text-right">Penerimaan</TableHead>
              <TableHead className="text-right">Potongan</TableHead>
              <TableHead className="text-right">Diterima</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Peringatan</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {baris.map((b) => (
              <TableRow key={b.id}>
                <TableCell>
                  <Checkbox
                    aria-label={`Pilih ${b.nama}`}
                    checked={dipilih.has(b.id) && b.sumber !== "migrasi"}
                    disabled={b.sumber === "migrasi"}
                    onCheckedChange={(c) => ubahPilih(b.id, c === true)}
                  />
                </TableCell>
                <TableCell>
                  <button type="button" className="text-left font-medium hover:underline" onClick={() => setDialog({ jenis: "rincian", slip: b })}>
                    {b.nama}
                  </button>
                  <div className="text-xs text-muted-foreground">
                    {b.nomor_slip}
                    {b.status_karyawan === "nonaktif" ? " · nonaktif" : ""}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <span className={cn(b.hk_aktual_manual && "underline decoration-dotted")} title={b.hk_aktual_manual ? "HK aktual manual" : undefined}>
                    {b.hk_aktual}
                  </span>
                  {" / "}
                  <span className={cn(b.hk_target_manual && "underline decoration-dotted")} title={b.hk_target_manual ? "HK target manual" : undefined}>
                    {b.hk_target}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatRupiah(b.total_penerimaan)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatRupiah(b.total_potongan)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatRupiah(b.diterima)}</TableCell>
                <TableCell>
                  <Badge variant={b.status === "draft" ? "outline" : "default"} className={KELAS_STATUS[b.status]}>
                    {LABEL_STATUS_SLIP[b.status]}
                  </Badge>
                  {b.status === "dibayar" && <div className="text-xs text-muted-foreground">{formatTanggal(b.dibayar_pada)}</div>}
                  {b.sumber === "migrasi" ? (
                    <Badge variant="secondary" className="mt-1" title="Diimpor dari sheet v1.3 apa adanya; hanya-baca">
                      Arsip v1.3 · tanpa PDF
                    </Badge>
                  ) : (
                    b.status === "dibayar" && !b.pdf_path && <div className="text-xs text-destructive">PDF belum ada</div>
                  )}
                </TableCell>
                <TableCell className="max-w-72">
                  {b.peringatan?.length ? (
                    <ul className="space-y-0.5 text-xs">
                      {b.peringatan.map((p) => (
                        <li key={p} className="flex gap-1">
                          <TriangleAlert className="mt-0.5 size-3 shrink-0 text-warning" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`Aksi slip ${b.nama}`} disabled={sedangProses}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setDialog({ jenis: "rincian", slip: b })}>
                        <FileText />
                        Rincian
                      </DropdownMenuItem>
                      {b.sumber !== "migrasi" && (
                      <DropdownMenuItem asChild>
                        <a href={`/admin/slip-gaji/pratinjau/${b.id}`} target="_blank" rel="noopener">
                          <Eye />
                          Pratinjau PDF
                        </a>
                      </DropdownMenuItem>
                      )}
                      {b.sumber !== "migrasi" && (
                      <>
                      {b.status === "draft" && (
                        <DropdownMenuItem onSelect={() => bukaUbah(b)}>
                          <Pencil />
                          Ubah draft
                        </DropdownMenuItem>
                      )}
                      {b.status === "dibayar" && (
                        <>
                          <DropdownMenuItem onSelect={() => unduh(b.id)} disabled={!b.pdf_path}>
                            <Download />
                            Unduh PDF
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => jalankan(() => buatUlangPdf(b.id))}>
                            <RefreshCw />
                            Buat ulang PDF
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuSeparator />
                      {b.status === "final" && (
                        <DropdownMenuItem onSelect={() => setDialog({ jenis: "batal_final", slip: b, alasan: "" })}>
                          <Undo2 />
                          Batal final
                        </DropdownMenuItem>
                      )}
                      {b.status === "dibayar" && (
                        <DropdownMenuItem onSelect={() => setDialog({ jenis: "batal_bayar", slip: b, alasan: "" })}>
                          <Undo2 />
                          Batal dibayar
                        </DropdownMenuItem>
                      )}
                      {b.status === "draft" && (
                        <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ jenis: "hapus", slip: b, alasan: "" })}>
                          <Trash2 />
                          Hapus draft
                        </DropdownMenuItem>
                      )}
                      </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
            {!baris.length && (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada slip untuk {formatPeriode(bulan, tahun)}. Tekan Generate.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        HK bergaris titik = diubah manual. Finalkan mengambil ulang insentif dan menghitung ulang semua komponen. PDF dibuat saat slip
        ditandai dibayar.
      </p>

      <Dialog open={!!dialog} onOpenChange={(b) => !b && !sedangProses && setDialog(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          {dialog?.jenis === "rincian" && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog.slip.nama} · {formatPeriode(dialog.slip.bulan, dialog.slip.tahun)}
                </DialogTitle>
                <DialogDescription>
                  {dialog.slip.nomor_slip} · HK {dialog.slip.hk_aktual} / {dialog.slip.hk_target} · bank {dialog.slip.bank ?? "—"}
                </DialogDescription>
              </DialogHeader>
              {dialog.slip.peringatan?.length ? (
                <ul className="space-y-1 rounded-md border border-warning px-3 py-2 text-sm">
                  {dialog.slip.peringatan.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : null}
              <RincianSlip slip={dialog.slip} />
            </>
          )}
          {dialog?.jenis === "ubah" && (
            <>
              <DialogHeader>
                <DialogTitle>Ubah draft {dialog.slip.nama}</DialogTitle>
                <DialogDescription>Semua komponen dihitung ulang di server, termasuk mengambil ulang insentif.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                {(
                  [
                    ["hk_target", "hk_target_otomatis", "HK target", `Otomatis (periode gaji: ${dialog.slip.hk_target_periode})`],
                    ["hk_aktual", "hk_aktual_otomatis", "HK aktual", "Otomatis (jumlah hari rekap)"],
                  ] as const
                ).map(([kunci, otomatis, label, keterangan]) => (
                  <div key={kunci} className="grid gap-1.5">
                    <Label htmlFor={`ubah-${kunci}`}>{label}</Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id={`ubah-${kunci}`}
                        inputMode="numeric"
                        className="w-24"
                        value={dialog.form[otomatis] ? "" : dialog.form[kunci]}
                        placeholder="otomatis"
                        disabled={dialog.form[otomatis]}
                        onChange={(e) => setDialog({ ...dialog, form: { ...dialog.form, [kunci]: e.target.value.replace(/\D/g, "") } })}
                      />
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={dialog.form[otomatis]}
                          onCheckedChange={(c) => setDialog({ ...dialog, form: { ...dialog.form, [otomatis]: c === true } })}
                        />
                        {keterangan}
                      </label>
                    </div>
                  </div>
                ))}
                <div className="grid gap-1.5">
                  <Label htmlFor="ubah-pph21">PPh 21 (Rp)</Label>
                  <Input
                    id="ubah-pph21"
                    inputMode="numeric"
                    className="w-40"
                    value={dialog.form.pph21}
                    onChange={(e) => setDialog({ ...dialog, form: { ...dialog.form, pph21: e.target.value.replace(/\D/g, "") } })}
                  />
                </div>
              </div>
            </>
          )}
          {dialog?.jenis === "bayar" && (
            <>
              <DialogHeader>
                <DialogTitle>Tandai {pilihanFinal.length} slip dibayar</DialogTitle>
                <DialogDescription>
                  Total {formatRupiah(total(pilihanFinal))}. Insentif terkait yang belum dibayar ikut ditandai dibayar. PDF slip dibuat otomatis.
                </DialogDescription>
              </DialogHeader>
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {pilihanFinal.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2">
                    <span>{b.nama}</span>
                    <span className="tabular-nums">{formatRupiah(b.diterima)}</span>
                  </li>
                ))}
              </ul>
              <div className="grid gap-1.5">
                <Label htmlFor="tanggal-bayar-slip">Tanggal bayar</Label>
                <Input
                  id="tanggal-bayar-slip"
                  type="date"
                  max={hariIni}
                  value={dialog.tanggal}
                  onChange={(e) => setDialog({ ...dialog, tanggal: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">Tanggal bayar periode gaji: {formatTanggal(periode.tanggal_bayar)}.</p>
              </div>
            </>
          )}
          {(dialog?.jenis === "batal_final" || dialog?.jenis === "batal_bayar" || dialog?.jenis === "hapus") && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog.jenis === "batal_final" ? "Batal final" : dialog.jenis === "batal_bayar" ? "Batal dibayar" : "Hapus slip draft"}{" "}
                  {dialog.slip.nama}
                </DialogTitle>
                <DialogDescription>
                  {dialog.jenis === "batal_final"
                    ? "Slip kembali menjadi draft dan bisa diubah. Tercatat di audit."
                    : dialog.jenis === "batal_bayar"
                      ? "Slip kembali final; insentif yang dibayar lewat slip ini kembali belum dibayar. Tercatat di audit."
                      : "Slip dihapus dari daftar (data lama tetap tersimpan di audit) dan bisa digenerate lagi."}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="alasan-slip">Alasan</Label>
                <Textarea id="alasan-slip" value={dialog.alasan} onChange={(e) => setDialog({ ...dialog, alasan: e.target.value })} maxLength={200} />
              </div>
            </>
          )}
          {dialog && dialog.jenis !== "rincian" && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialog(null)} disabled={sedangProses}>
                Batal
              </Button>
              <Button onClick={simpanDialog} disabled={sedangProses} variant={dialog.jenis === "hapus" ? "destructive" : "default"}>
                {sedangProses && <Loader2 className="animate-spin" />}
                {dialog.jenis === "ubah"
                  ? "Simpan & hitung ulang"
                  : dialog.jenis === "bayar"
                    ? "Tandai dibayar"
                    : dialog.jenis === "hapus"
                      ? "Hapus"
                      : dialog.jenis === "batal_final"
                        ? "Batal final"
                        : "Batal dibayar"}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
