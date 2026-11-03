"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CloudOff, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { DialogHasilRekap, type HasilDialog } from "@/components/rekap/dialog-hasil-rekap";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatBulat, formatRupiah } from "@/lib/format";
import type { HasilAksi } from "@/lib/rekap/galat";
import { cn } from "@/lib/utils";
import {
  ISIAN_KOSONG,
  LABEL_PRIORITAS,
  dataKeIsian,
  isianKeData,
  saringAngka,
  skemaDataRekap,
  type DataRekap,
  type FieldAngka,
  type IsianRekap,
  type ProdukRekap,
  type RingkasanRekap,
} from "@/lib/validasi/rekap";

type ProdukNplus = { id: string; nama: string; tersedia: number };

type Props = {
  produk: ProdukRekap[];
  nplus: ProdukNplus | null;
  awal: DataRekap | null;
  /** Kunci localStorage untuk draft offline (motoris). Tanpa kunci = tanpa draft. */
  kunciDraft?: string;
  /** Admin: alasan wajib diisi. */
  butuhAlasan?: boolean;
  labelKirim?: string;
  /** Motoris: rekap tanggal ini dikunci admin (keputusan No. 25). Server tetap menolak. */
  terkunci?: boolean;
  /** Motoris: hasil dari server tampil di dialog, form tetap terbuka. Tanpa ini = toast. */
  dialogHasil?: boolean;
  kirim: (data: DataRekap, alasan: string) => Promise<HasilAksi & { ringkasan?: RingkasanRekap | null }>;
  onBerhasil?: () => void;
};

const BATAS_TUNGGU_MS = 30_000;
const PESAN_TANPA_KONEKSI = "Tidak ada koneksi internet. Data belum terkirim, coba kirim lagi.";

/** Sinyal lemah bisa membuat request menggantung tanpa galat; anggap gagal setelah batas tunggu. */
function denganBatasTunggu<T>(janji: Promise<T>): Promise<T> {
  return new Promise((selesai, gagal) => {
    const timer = setTimeout(() => gagal(new Error("Server tidak menjawab")), BATAS_TUNGGU_MS);
    janji.then(selesai, gagal).finally(() => clearTimeout(timer));
  });
}

type Draft = { isian: IsianRekap; disimpan: string };

function bacaDraft(kunci: string): Draft | null {
  try {
    const teks = window.localStorage.getItem(kunci);
    return teks ? (JSON.parse(teks) as Draft) : null;
  } catch {
    return null;
  }
}

function tulisDraft(kunci: string, isian: IsianRekap) {
  try {
    window.localStorage.setItem(kunci, JSON.stringify({ isian, disimpan: new Date().toISOString() } satisfies Draft));
  } catch {
    // Penyimpanan penuh/diblokir: draft tidak tersimpan, form tetap berjalan.
  }
}

function hapusDraft(kunci: string) {
  try {
    window.localStorage.removeItem(kunci);
  } catch {}
}

const formatJam = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

function FieldAngkaInput({
  id,
  label,
  value,
  onChange,
  rupiah,
  keterangan,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  rupiah?: boolean;
  keterangan?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(saringAngka(e.target.value, rupiah ? 10 : 7))}
        placeholder="0"
        className="h-11 text-right text-base tabular-nums"
      />
      {keterangan && <p className="text-xs text-muted-foreground">{keterangan}</p>}
    </div>
  );
}

export function FormRekap({ produk, nplus, awal, kunciDraft, butuhAlasan, labelKirim = "Kirim rekap", terkunci = false, dialogHasil, kirim, onBerhasil }: Props) {
  const [isian, setIsian] = useState<IsianRekap>(() => (awal ? dataKeIsian(awal) : ISIAN_KOSONG));
  const [alasan, setAlasan] = useState("");
  const [draftDari, setDraftDari] = useState<string | null>(null);
  const [galatServer, setGalatServer] = useState<{ pesan: string; produkId?: string } | null>(null);
  const [hasilDialog, setHasilDialog] = useState<HasilDialog | null>(null);
  const [sedangKirim, mulai] = useTransition();

  // Draft offline: dimuat setelah mount (localStorage hanya ada di browser).
  useEffect(() => {
    if (!kunciDraft) return;
    const draft = bacaDraft(kunciDraft);
    if (!draft) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sinkron sekali dari localStorage setelah hidrasi
    setIsian(draft.isian);
    setDraftDari(draft.disimpan);
  }, [kunciDraft]);

  useEffect(() => {
    if (!kunciDraft) return;
    const online = () => {
      if (bacaDraft(kunciDraft)) toast.info("Sinyal kembali. Tekan Kirim untuk mengirim draft rekap.");
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [kunciDraft]);

  function ubah(baru: IsianRekap) {
    setIsian(baru);
    setGalatServer(null);
    // Tanpa sinyal: simpan draft setiap perubahan.
    if (kunciDraft && typeof navigator !== "undefined" && !navigator.onLine) {
      tulisDraft(kunciDraft, baru);
      setDraftDari(new Date().toISOString());
    }
  }

  function ubahField(f: FieldAngka, v: string) {
    ubah({ ...isian, [f]: v });
  }

  function ubahItem(id: string, kolom: "ec" | "qty", v: string) {
    const lama = isian.items[id] ?? { ec: "", qty: "" };
    ubah({ ...isian, items: { ...isian.items, [id]: { ...lama, [kolom]: saringAngka(v, 7) } } });
  }

  const data = useMemo(() => isianKeData(isian), [isian]);

  // Validasi di layar (server tetap memeriksa ulang).
  const galatProduk = useMemo(() => {
    const g = new Map<string, string>();
    const pakai = new Map<string, number>();
    for (const i of data.items) pakai.set(i.produk_id, i.qty);
    if (nplus && data.nplus > 0) pakai.set(nplus.id, (pakai.get(nplus.id) ?? 0) + data.nplus);
    for (const p of produk) {
      const i = data.items.find((x) => x.produk_id === p.id);
      if (i && i.ec > i.qty) g.set(p.id, `EC (${i.ec}) tidak boleh melebihi QTY (${i.qty})`);
      else if ((pakai.get(p.id) ?? 0) > p.tersedia)
        g.set(p.id, `Melebihi stok (tersedia ${formatBulat(p.tersedia)}${p.id === nplus?.id && data.nplus ? ", termasuk N+" : ""})`);
    }
    if (galatServer?.produkId) g.set(galatServer.produkId, galatServer.pesan);
    return g;
  }, [data, produk, nplus, galatServer]);

  const nplusLebih = !!nplus && data.nplus > 0 && !produk.some((p) => p.id === nplus.id) && data.nplus > nplus.tersedia;

  const totalNominal = produk
    .filter((p) => p.kategori === "rokok")
    .reduce((n, p) => n + (data.items.find((i) => i.produk_id === p.id)?.qty ?? 0) * (p.harga ?? 0), 0);
  const totalQtyRokok = produk
    .filter((p) => p.kategori === "rokok")
    .reduce((n, p) => n + (data.items.find((i) => i.produk_id === p.id)?.qty ?? 0), 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sedangKirim) return;
    const cek = skemaDataRekap.safeParse(data);
    if (!cek.success) {
      toast.error(cek.error.issues[0]?.message ?? "Data rekap tidak valid.");
      return;
    }
    if (galatProduk.size || nplusLebih) {
      toast.error("Ada produk yang perlu diperbaiki (ditandai merah).");
      return;
    }
    if (butuhAlasan && alasan.trim().length < 3) {
      toast.error("Alasan wajib diisi (min. 3 karakter).");
      return;
    }
    mulai(async () => {
      let hasil: Awaited<ReturnType<Props["kirim"]>>;
      try {
        hasil = await denganBatasTunggu(kirim(cek.data, alasan.trim()));
      } catch {
        // Gagal jaringan (sinyal hilang): simpan draft, kirim manual nanti.
        if (kunciDraft) {
          tulisDraft(kunciDraft, isian);
          setDraftDari(new Date().toISOString());
        }
        if (dialogHasil) {
          setHasilDialog({ ok: false, pesan: PESAN_TANPA_KONEKSI });
        } else if (kunciDraft) {
          toast.error("Sinyal hilang. Rekap disimpan sebagai draft di HP ini; tekan Kirim lagi saat online.", { duration: 10000 });
        } else {
          toast.error("Gagal terhubung ke server. Coba lagi.");
        }
        return;
      }
      if (!hasil.ok) {
        setGalatServer({ pesan: hasil.pesan, produkId: hasil.produkId });
        if (dialogHasil) setHasilDialog({ ok: false, pesan: hasil.pesan });
        else toast.error(hasil.pesan, { duration: 10000 });
        return;
      }
      if (kunciDraft) hapusDraft(kunciDraft);
      setDraftDari(null);
      if (dialogHasil) {
        // Form tetap terbuka menampilkan data yang tersimpan.
        setIsian(dataKeIsian(cek.data));
        setHasilDialog({ ok: true, ringkasan: hasil.ringkasan ?? null });
      } else {
        toast.success(hasil.pesan);
      }
      onBerhasil?.();
    });
  }

  const kategori = [
    { id: "rokok", label: "Rokok" },
    { id: "gonusa", label: "Gonusa" },
  ] as const;

  return (
    <form onSubmit={submit}>
      <fieldset disabled={sedangKirim} className="min-w-0 space-y-4">
        {draftDari && (
          <Alert className="border-warning">
            <CloudOff className="text-warning" />
            <AlertTitle>Draft belum terkirim</AlertTitle>
            <AlertDescription>
              Disimpan di HP ini pukul {formatJam.format(new Date(draftDari))}. Periksa lalu tekan {labelKirim}.
            </AlertDescription>
          </Alert>
        )}

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Kunjungan</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 px-4">
            <FieldAngkaInput id="call" label="Call" value={isian.call} onChange={(v) => ubahField("call", v)} />
            <FieldAngkaInput id="ec_p1" label="EC P1" value={isian.ec_p1} onChange={(v) => ubahField("ec_p1", v)} />
            <FieldAngkaInput id="ec_p2" label="EC P2" value={isian.ec_p2} onChange={(v) => ubahField("ec_p2", v)} />
          </CardContent>
        </Card>

        {kategori.map((kat) => {
          const daftar = produk.filter((p) => p.kategori === kat.id);
          if (!daftar.length) return null;
          return (
            <section key={kat.id} className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase">{kat.label}</h2>
              <ul className="space-y-2">
                {daftar.map((p) => {
                  const i = isian.items[p.id] ?? { ec: "", qty: "" };
                  const galat = galatProduk.get(p.id);
                  const qty = Number(i.qty || 0);
                  return (
                    <li key={p.id} className={cn("rounded-lg border bg-background p-3", galat && "border-destructive")}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{p.nama}</span>
                            {p.prioritas && <Badge className="bg-accent text-accent-foreground">{LABEL_PRIORITAS[p.prioritas]}</Badge>}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            tersedia {formatBulat(p.tersedia)} {p.satuan}
                            {p.kategori === "rokok" && qty > 0 && p.harga ? ` · ${formatRupiah(qty * p.harga)}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div className="grid gap-1">
                          <Label htmlFor={`ec-${p.id}`} className="text-xs text-muted-foreground">
                            EC
                          </Label>
                          <Input
                            id={`ec-${p.id}`}
                            inputMode="numeric"
                            value={i.ec}
                            onChange={(e) => ubahItem(p.id, "ec", e.target.value)}
                            placeholder="0"
                            aria-invalid={!!galat}
                            className="h-11 text-right text-base tabular-nums"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor={`qty-${p.id}`} className="text-xs text-muted-foreground">
                            QTY ({p.satuan})
                          </Label>
                          <Input
                            id={`qty-${p.id}`}
                            inputMode="numeric"
                            value={i.qty}
                            onChange={(e) => ubahItem(p.id, "qty", e.target.value)}
                            placeholder="0"
                            aria-invalid={!!galat}
                            className="h-11 text-right text-base tabular-nums"
                          />
                        </div>
                      </div>
                      {galat && <p className="mt-1.5 text-xs text-destructive">{galat}</p>}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {!produk.length && (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Tidak ada produk ber-stok pada tanggal ini.</p>
        )}

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Setoran</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 px-4">
            <div className="col-span-2 rounded-md bg-muted p-3">
              <p className="text-xs text-muted-foreground">Total rokok (perkiraan)</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatRupiah(totalNominal)} <span className="text-sm font-normal text-muted-foreground">· {formatBulat(totalQtyRokok)} bks</span>
              </p>
            </div>
            <div className="col-span-2">
              <FieldAngkaInput id="tunai_gonusa" label="Setoran tunai Gonusa (Rp)" rupiah value={isian.tunai_gonusa} onChange={(v) => ubahField("tunai_gonusa", v)} />
            </div>
            {nplus && (
              <div className="col-span-2">
                <FieldAngkaInput
                  id="nplus"
                  label={`N+ ${nplus.nama}`}
                  value={isian.nplus}
                  onChange={(v) => ubahField("nplus", v)}
                  keterangan={`Barang bonus, tidak dihitung penjualan. Tersedia ${formatBulat(nplus.tersedia)}.`}
                />
                {nplusLebih && <p className="mt-1 text-xs text-destructive">N+ melebihi stok {nplus.nama}.</p>}
              </div>
            )}
            <FieldAngkaInput id="transfer" label="Transfer (Rp)" rupiah value={isian.transfer} onChange={(v) => ubahField("transfer", v)} />
            <FieldAngkaInput id="biaya" label="Biaya (Rp)" rupiah value={isian.biaya} onChange={(v) => ubahField("biaya", v)} />
          </CardContent>
        </Card>

        {butuhAlasan && (
          <div className="grid gap-1.5">
            <Label htmlFor="alasan-rekap">Alasan koreksi</Label>
            <Textarea id="alasan-rekap" value={alasan} onChange={(e) => setAlasan(e.target.value)} maxLength={200} placeholder="Mis. rekap terlewat, salah input QTY" />
          </div>
        )}

        {galatServer && !galatServer.produkId && (
          <Alert variant="destructive">
            <AlertDescription>{galatServer.pesan}</AlertDescription>
          </Alert>
        )}

        <Button type="submit" className="h-12 w-full text-base" disabled={sedangKirim || terkunci}>
          {sedangKirim ? <Loader2 className="animate-spin" /> : <Send />}
          {sedangKirim ? "Menyimpan…" : labelKirim}
        </Button>
      </fieldset>
      <DialogHasilRekap hasil={hasilDialog} onTutup={() => setHasilDialog(null)} />
    </form>
  );
}
