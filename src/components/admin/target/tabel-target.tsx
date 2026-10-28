"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, Loader2, Save, Search, Trash2, Undo2, Upload } from "lucide-react";
import { toast } from "sonner";
import { hapusTarget, simpanTarget } from "@/app/admin/target-kpi/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { tulisCsv, unduhTeks } from "@/lib/csv";
import { formatPeriode } from "@/lib/format";
import type { BarisPeriode } from "@/lib/validasi/periode";
import {
  INFO_KPI,
  KODE_KPI,
  KOLOM_CSV,
  periksaNilai,
  targetTidakLengkap,
  teksKeAngka,
  type BarisMotoris,
  type BarisTarget,
  type BarisTargetKirim,
  type KodeKpi,
  type NilaiTarget,
} from "@/lib/validasi/target";
import { DialogAlasan } from "./dialog-alasan";
import { DialogImportTarget } from "./dialog-import-target";
import { DialogSalinTarget } from "./dialog-salin-target";

type Isian = Record<KodeKpi, string>;

const ISIAN_KOSONG = Object.fromEntries(KODE_KPI.map((k) => [k, ""])) as Isian;

function keIsian(t: BarisTarget | undefined): Isian {
  if (!t) return ISIAN_KOSONG;
  return Object.fromEntries(KODE_KPI.map((k) => [k, String(Number(t[k]))])) as Isian;
}

// Hanya angka (dan pemisah desimal untuk Call).
function saringKetik(kode: KodeKpi, teks: string): string {
  return INFO_KPI[kode].desimal ? teks.replace(/[^\d.,]/g, "").slice(0, 10) : teks.replace(/\D/g, "").slice(0, 7);
}

type Props = {
  periode: BarisPeriode;
  semuaPeriode: BarisPeriode[];
  motoris: BarisMotoris[];
  target: BarisTarget[];
};

type Konfirmasi = { jenis: "simpan"; baris: BarisTargetKirim[]; jumlahUbah: number } | { jenis: "hapus"; target: BarisTarget; nama: string };

export function TabelTarget({ periode, semuaPeriode, motoris, target }: Props) {
  const router = useRouter();
  const bacaSaja = periode.status === "ditutup";
  const petaTarget = useMemo(() => new Map(target.map((t) => [t.karyawan_id, t])), [target]);

  const [isian, setIsian] = useState<Record<string, Isian>>(() =>
    Object.fromEntries(motoris.map((m) => [m.id, keIsian(petaTarget.get(m.id))])),
  );
  const [cari, setCari] = useState("");
  const [konfirmasi, setKonfirmasi] = useState<Konfirmasi | null>(null);
  const [salinBuka, setSalinBuka] = useState(false);
  const [importBuka, setImportBuka] = useState(false);
  const [sedangProses, mulai] = useTransition();

  // Status tiap baris dihitung dari isian sekarang.
  const baris = useMemo(
    () =>
      motoris.map((m) => {
        const lama = petaTarget.get(m.id);
        const sekarang = isian[m.id] ?? ISIAN_KOSONG;
        const awal = keIsian(lama);
        const berubah = KODE_KPI.some((k) => sekarang[k] !== awal[k]);
        const kosong = KODE_KPI.every((k) => sekarang[k].trim() === "");
        const galat: Partial<Record<KodeKpi, string>> = {};
        const nilai = {} as NilaiTarget;
        for (const k of KODE_KPI) {
          const angka = teksKeAngka(sekarang[k]);
          const v = angka ?? (k === "hk" ? periode.hk_target : 0);
          const pesan = angka === null ? null : periksaNilai(k, v);
          if (pesan) galat[k] = pesan;
          nilai[k] = v;
        }
        return { motoris: m, lama, sekarang, berubah, kosong, galat, nilai };
      }),
    [motoris, petaTarget, isian, periode.hk_target],
  );

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return q ? baris.filter((b) => [b.motoris.nama, b.motoris.id_karyawan].some((t) => t.toLowerCase().includes(q))) : baris;
  }, [baris, cari]);

  const diubah = baris.filter((b) => b.berubah && !(b.kosong && !b.lama));
  const adaGalat = diubah.some((b) => Object.keys(b.galat).length > 0);
  const jumlahTerisi = target.length;

  function ubahSel(id: string, kode: KodeKpi, teks: string) {
    setIsian((s) => {
      const lama = s[id] ?? ISIAN_KOSONG;
      const baru = { ...lama, [kode]: saringKetik(kode, teks) };
      // Baris baru: HK otomatis = HK target periode begitu salah satu KPI diisi.
      if (!petaTarget.has(id) && kode !== "hk" && baru[kode] !== "" && lama.hk === "") baru.hk = String(periode.hk_target);
      return { ...s, [id]: baru };
    });
  }

  function batalkan() {
    setIsian(Object.fromEntries(motoris.map((m) => [m.id, keIsian(petaTarget.get(m.id))])));
  }

  function kirimSimpan(dataBaris: BarisTargetKirim[], alasan: string | null): Promise<string | null> {
    return new Promise((selesai) => {
      mulai(async () => {
        const hasil = await simpanTarget({ periode_id: periode.id, baris: dataBaris, alasan: alasan ?? undefined });
        if (!hasil.ok) {
          if (hasil.perluAlasan && !alasan) {
            setKonfirmasi({ jenis: "simpan", baris: dataBaris, jumlahUbah: dataBaris.length });
            selesai(null);
            return;
          }
          toast.error(hasil.pesan, { duration: 10000 });
          selesai(hasil.pesan);
          return;
        }
        toast.success(hasil.pesan);
        setKonfirmasi(null);
        selesai(null);
      });
    });
  }

  function simpan() {
    if (adaGalat) {
      toast.error("Ada isian yang tidak valid (ditandai merah). Perbaiki dulu sebelum menyimpan.");
      return;
    }
    if (!diubah.length) return;
    const dataBaris = diubah.map((b) => ({ karyawan_id: b.motoris.id, ...b.nilai }));
    const jumlahUbah = diubah.filter((b) => b.lama).length;
    // Mengubah target yang sudah ada wajib alasan; target baru tidak.
    if (jumlahUbah) setKonfirmasi({ jenis: "simpan", baris: dataBaris, jumlahUbah });
    else void kirimSimpan(dataBaris, null);
  }

  function gantiPeriode(id: string) {
    if (diubah.length && !window.confirm("Perubahan yang belum disimpan akan hilang. Lanjut ganti periode?")) return;
    router.push(`/admin/target-kpi?periode=${id}`);
  }

  function unduhTemplate() {
    const isi = tulisCsv([
      [...KOLOM_CSV],
      ...motoris.map((m) => {
        const t = petaTarget.get(m.id);
        return [m.id_karyawan, ...KODE_KPI.map((k) => (t ? Number(t[k]) : ""))];
      }),
    ]);
    unduhTeks(`target-kpi-${periode.tahun}-${String(periode.bulan).padStart(2, "0")}.csv`, isi);
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <Select value={periode.id} onValueChange={gantiPeriode}>
            <SelectTrigger className="h-9! w-52" aria-label="Pilih periode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {semuaPeriode.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {formatPeriode(p.bulan, p.tahun)}
                  {p.status === "aktif" ? " · aktif" : p.status === "ditutup" ? " · ditutup" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari nama atau ID…"
              className="h-9 pl-8"
              aria-label="Cari motoris"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!bacaSaja && (
            <>
              <Button variant="outline" className="h-9" onClick={() => setSalinBuka(true)} disabled={sedangProses}>
                <Copy /> Salin periode lain
              </Button>
              <Button variant="outline" className="h-9" onClick={() => setImportBuka(true)} disabled={sedangProses}>
                <Upload /> Import CSV
              </Button>
            </>
          )}
          <Button variant="outline" className="h-9" onClick={unduhTemplate}>
            <Download /> Template CSV
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          {motoris.length} motoris aktif · {jumlahTerisi} target terisi · HK target periode{" "}
          <span className="font-medium text-foreground tabular-nums">{periode.hk_target}</span>
        </p>
        {!bacaSaja && (
          <div className="flex items-center gap-2">
            {diubah.length > 0 && (
              <Button variant="ghost" className="h-9" onClick={batalkan} disabled={sedangProses}>
                <Undo2 /> Batal
              </Button>
            )}
            <Button className="h-9" onClick={simpan} disabled={!diubah.length || sedangProses}>
              {sedangProses ? <Loader2 className="animate-spin" /> : <Save />}
              Simpan perubahan{diubah.length ? ` (${diubah.length})` : ""}
            </Button>
          </div>
        )}
      </div>

      {/* Tabel */}
      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-44">Motoris</TableHead>
              {KODE_KPI.map((k) => (
                <TableHead key={k} className="text-right whitespace-nowrap">
                  <span className="block">{INFO_KPI[k].label}</span>
                  <span className="block text-[11px] font-normal text-muted-foreground">{INFO_KPI[k].satuan}</span>
                </TableHead>
              ))}
              <TableHead className="min-w-36">Keterangan</TableHead>
              {!bacaSaja && <TableHead className="w-12" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {tampil.length ? (
              tampil.map((b) => {
                const tandai = b.berubah && !(b.kosong && !b.lama);
                return (
                  <TableRow key={b.motoris.id} className={tandai ? "bg-accent/15 hover:bg-accent/25" : undefined}>
                    <TableCell>
                      <span className="block font-medium">{b.motoris.nama}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{b.motoris.id_karyawan}</span>
                    </TableCell>
                    {KODE_KPI.map((k) => (
                      <TableCell key={k} className="px-1.5 text-right">
                        <Input
                          value={b.sekarang[k]}
                          onChange={(e) => ubahSel(b.motoris.id, k, e.target.value)}
                          placeholder={!b.lama && k === "hk" ? String(periode.hk_target) : "0"}
                          inputMode={INFO_KPI[k].desimal ? "decimal" : "numeric"}
                          aria-label={`${INFO_KPI[k].label} ${b.motoris.nama}`}
                          aria-invalid={b.galat[k] ? true : undefined}
                          title={b.galat[k]}
                          className="h-9 w-20 text-right tabular-nums"
                          readOnly={bacaSaja}
                          disabled={sedangProses}
                        />
                      </TableCell>
                    ))}
                    <TableCell>
                      {Object.values(b.galat)[0] ? (
                        <span className="text-xs text-destructive">{Object.values(b.galat)[0]}</span>
                      ) : !b.lama && b.kosong ? (
                        <Badge variant="secondary" className="text-muted-foreground">
                          Belum ada target
                        </Badge>
                      ) : targetTidakLengkap(b.nilai) ? (
                        <Badge className="bg-warning text-warning-foreground">Target tidak ditemukan</Badge>
                      ) : tandai ? (
                        <Badge className="bg-accent text-accent-foreground">{b.lama ? "Diubah" : "Baru"}</Badge>
                      ) : null}
                    </TableCell>
                    {!bacaSaja && (
                      <TableCell>
                        {b.lama && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 text-muted-foreground hover:text-destructive"
                            onClick={() => setKonfirmasi({ jenis: "hapus", target: b.lama!, nama: b.motoris.nama })}
                            disabled={sedangProses}
                          >
                            <Trash2 />
                            <span className="sr-only">Hapus target {b.motoris.nama}</span>
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={KODE_KPI.length + 3} className="h-24 text-center text-muted-foreground">
                  {motoris.length ? "Tidak ada motoris yang cocok." : "Belum ada motoris aktif. Tambahkan di menu Karyawan."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Kolom kosong disimpan sebagai 0; HK kosong = HK target periode. Baris dengan target Call, Kopi, atau HK = 0 berstatus
        &quot;target tidak ditemukan&quot; saat realisasi dihitung.
      </p>

      <DialogAlasan
        buka={konfirmasi?.jenis === "simpan"}
        judul="Alasan perubahan target"
        deskripsi={
          konfirmasi?.jenis === "simpan"
            ? `${konfirmasi.jumlahUbah} target yang sudah ada akan diubah. Satu alasan berlaku untuk seluruh simpan ini.`
            : ""
        }
        tombol="Simpan"
        onKirim={(alasan) => (konfirmasi?.jenis === "simpan" ? kirimSimpan(konfirmasi.baris, alasan) : Promise.resolve(null))}
        onTutup={() => !sedangProses && setKonfirmasi(null)}
      />
      <DialogAlasan
        buka={konfirmasi?.jenis === "hapus"}
        judul="Hapus target?"
        deskripsi={
          konfirmasi?.jenis === "hapus"
            ? `Target ${konfirmasi.nama} untuk ${formatPeriode(periode.bulan, periode.tahun)} dihapus (tetap tersimpan di audit log).`
            : ""
        }
        tombol="Hapus target"
        destruktif
        onKirim={async (alasan) => {
          if (konfirmasi?.jenis !== "hapus") return null;
          const hasil = await hapusTarget(konfirmasi.target.id, alasan);
          if (!hasil.ok) return hasil.pesan;
          toast.success(hasil.pesan);
          setKonfirmasi(null);
          return null;
        }}
        onTutup={() => setKonfirmasi(null)}
      />
      {!bacaSaja && (
        <>
          <DialogSalinTarget buka={salinBuka} onTutup={() => setSalinBuka(false)} tujuan={periode} semuaPeriode={semuaPeriode} />
          <DialogImportTarget buka={importBuka} onTutup={() => setImportBuka(false)} periode={periode} />
        </>
      )}
    </div>
  );
}
