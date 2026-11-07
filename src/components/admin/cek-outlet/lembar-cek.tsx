"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, ImageOff, Loader2, MapPin, Navigation } from "lucide-react";
import { toast } from "sonner";
import { buangFotoCek, catatHasilCek, urlFotoCek } from "@/app/admin/cek-outlet/actions";
import { unggahFotoOutlet, type TahapUnggah } from "@/components/admin/outlet/unggah-foto";
import { Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { urlArah } from "@/lib/cek-outlet/navigasi";
import { haversineM } from "@/lib/cek-outlet/rute";
import {
  formatJarak,
  JARAK_PERINGATAN_M,
  LABEL_STATUS_ITEM,
  MAKS_CATATAN,
  STATUS_HASIL,
  type ItemCek,
  type StatusItem,
} from "@/lib/validasi/cek-outlet";
import { cn } from "cn";
import { BadgeStatusItem, KELAS_STATUS_ITEM } from "./badge-status-cek";
import type { Posisi } from "./use-posisi";

const fmtWaktu = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

type PropLembar = {
  item: ItemCek | null;
  nomor: number;
  terkunci: boolean;
  r2Siap: boolean;
  posisi: Posisi | null;
  galatPosisi: string | null;
  ambilSegar: () => Promise<{ posisi: Posisi } | { galat: string }>;
  onTutup: () => void;
};

/** Lembar bawah untuk mencatat / mengoreksi hasil cek satu outlet. */
export function LembarCek(p: PropLembar) {
  return (
    <Sheet open={!!p.item} onOpenChange={(b) => !b && p.onTutup()}>
      <SheetContent side="bottom" className="max-h-[92dvh] gap-0 overflow-y-auto rounded-t-xl p-0">
        {p.item && <IsiLembar key={p.item.id} {...p} item={p.item} />}
      </SheetContent>
    </Sheet>
  );
}

function IsiLembar({ item, nomor, terkunci, r2Siap, posisi, galatPosisi, ambilSegar, onTutup }: PropLembar & { item: ItemCek }) {
  const router = useRouter();
  const koreksi = item.status !== "belum";
  const [status, setStatus] = useState<StatusItem | null>(koreksi ? item.status : null);
  const [catatan, setCatatan] = useState(item.catatan_temuan ?? "");
  const [alasan, setAlasan] = useState("");
  const [galat, setGalat] = useState<{ status?: string; alasan?: string; catatan?: string }>({});
  const [fotoKey, setFotoKey] = useState<string | null>(null);
  const [pratinjau, setPratinjau] = useState<string | null>(null);
  const [urlFotoLama, setUrlFotoLama] = useState<string | null>(null);
  const [tahap, setTahap] = useState<TahapUnggah | "gps" | "simpan" | null>(null);
  const [progres, setProgres] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const tersimpan = useRef(false);
  const kunciFoto = useRef<string | null>(null);

  // Foto hasil cek sebelumnya (koreksi): presigned GET dibuat saat lembar dibuka.
  useEffect(() => {
    if (!item.foto_path || !r2Siap) return;
    let batal = false;
    void urlFotoCek(item.foto_path).then((u) => !batal && setUrlFotoLama(u));
    return () => {
      batal = true;
    };
  }, [item.foto_path, r2Siap]);

  // Lembar ditutup tanpa simpan: foto yang sudah terunggah dibuang (bila tidak dirujuk mana pun).
  useEffect(
    () => () => {
      if (!tersimpan.current && kunciFoto.current) void buangFotoCek(item.outlet.id, kunciFoto.current);
    },
    [item.outlet.id],
  );

  const jarakSekarang = posisi ? haversineM(posisi, item.outlet) : null;
  const jauh = jarakSekarang !== null && jarakSekarang > JARAK_PERINGATAN_M;
  const sibuk = tahap !== null;

  async function ambilFoto(file: File) {
    try {
      const { key, blob } = await unggahFotoOutlet(item.outlet.id, file, setTahap, setProgres);
      if (kunciFoto.current) void buangFotoCek(item.outlet.id, kunciFoto.current);
      kunciFoto.current = key;
      setFotoKey(key);
      setPratinjau(URL.createObjectURL(blob));
    } catch (e) {
      toast.error((e as Error).message || "Foto gagal diunggah.");
    } finally {
      setTahap(null);
      if (input.current) input.current.value = "";
    }
  }

  async function simpan() {
    if (!status) {
      setGalat({ status: "Pilih status hasil cek" });
      return;
    }
    if (koreksi && !alasan.trim()) {
      setGalat({ alasan: "Alasan koreksi wajib diisi" });
      return;
    }
    // GPS diambil otomatis saat simpan; gagal → simpan tanpa GPS dengan keterangan.
    let gps: { lat: number; lng: number; akurasi: number } | null = null;
    let ket: string | null = null;
    if (status !== "belum") {
      setTahap("gps");
      const h = await ambilSegar();
      if ("posisi" in h) gps = { lat: h.posisi.lat, lng: h.posisi.lng, akurasi: h.posisi.akurasi };
      else ket = h.galat;
    }
    setTahap("simpan");
    const hasil = await catatHasilCek(item.outlet.id, {
      itemId: item.id,
      status,
      catatan,
      fotoPath: fotoKey,
      lat: gps?.lat ?? null,
      lng: gps?.lng ?? null,
      akurasi: gps?.akurasi ?? null,
      keteranganGps: ket,
      alasan: koreksi ? alasan : null,
      koreksi,
    }).catch(() => ({ ok: false as const, pesan: "Gagal menyimpan. Periksa koneksi lalu coba lagi.", galat: undefined }));
    setTahap(null);
    if (!hasil.ok) {
      // Foto yang gagal dicatat sudah dibuang server.
      if (fotoKey) {
        kunciFoto.current = null;
        setFotoKey(null);
        setPratinjau(null);
      }
      setGalat(hasil.galat ?? {});
      toast.error(hasil.pesan);
      return;
    }
    tersimpan.current = true;
    if (gps) {
      const jarak = haversineM(gps, item.outlet);
      if (jarak > JARAK_PERINGATAN_M) toast.warning(`${hasil.pesan} Lokasi Anda ±${formatJarak(jarak)} dari titik outlet.`);
      else toast.success(`${hasil.pesan} ±${formatJarak(jarak)} dari titik outlet.`);
    } else if (status !== "belum") toast.success(`${hasil.pesan} Tanpa GPS (${ket}).`);
    else toast.success(hasil.pesan);
    if (fotoKey && koreksi && !hasil.fotoUtama) toast.info("Foto utama outlet tidak diganti karena sudah ada foto yang lebih baru.");
    onTutup();
    router.refresh();
  }

  const fotoTampil = pratinjau ?? urlFotoLama;

  return (
    <>
      <SheetHeader className="border-b p-4 pr-14">
        <SheetTitle className="flex items-center gap-2 text-left">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">
            {nomor}
          </span>
          <span className="truncate">{item.outlet.nama_outlet}</span>
        </SheetTitle>
        <SheetDescription className="text-left">
          {[item.outlet.kode_outlet, item.outlet.alamat_outlet].filter(Boolean).join(" · ") || "Tanpa kode"}
        </SheetDescription>
      </SheetHeader>

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <MapPin className="size-4 text-muted-foreground" />
          {jarakSekarang !== null ? (
            <span>
              Anda ±<span className="font-semibold">{formatJarak(jarakSekarang)}</span> dari titik outlet
              {posisi && posisi.akurasi > 50 && <span className="text-muted-foreground"> (akurasi ±{Math.round(posisi.akurasi)} m)</span>}
            </span>
          ) : (
            <span className="text-muted-foreground">{galatPosisi ? `${galatPosisi}.` : "Mencari lokasi…"} Hasil tetap bisa disimpan.</span>
          )}
          <Button asChild variant="outline" className="ml-auto h-11">
            <a href={urlArah(item.outlet)} target="_blank" rel="noreferrer">
              <Navigation /> Arah
            </a>
          </Button>
        </div>
        {jauh && (
          <div className="flex gap-2 rounded-lg border border-warning bg-warning/15 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>Lebih dari {JARAK_PERINGATAN_M} m dari titik outlet. Pastikan Anda di outlet yang benar (tetap boleh disimpan).</p>
          </div>
        )}

        {koreksi && (
          <div className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Hasil tercatat:</span>
              <BadgeStatusItem status={item.status} />
            </div>
            <p className="text-xs text-muted-foreground">
              {item.dicek_pada ? fmtWaktu.format(new Date(item.dicek_pada)) : ""}
              {item.dicek_oleh_nama ? ` · ${item.dicek_oleh_nama}` : ""} ·{" "}
              {item.jarak_m !== null ? `${formatJarak(item.jarak_m)} dari titik` : (item.keterangan_gps ?? "Tanpa GPS")}
            </p>
            <p className="text-xs">Mengubah hasil = koreksi; alasan wajib dan tercatat di audit.</p>
          </div>
        )}

        {terkunci ? (
          <Alert>
            <AlertDescription>Daftar cek sudah selesai. Buka kembali daftar untuk mencatat atau mengoreksi hasil.</AlertDescription>
          </Alert>
        ) : (
          <>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">
                Status <span className="text-destructive">*</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {STATUS_HASIL.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setStatus(s);
                      setGalat((g) => ({ ...g, status: undefined }));
                    }}
                    aria-pressed={status === s}
                    disabled={sibuk}
                    className={cn(
                      "min-h-14 rounded-lg border-2 px-2 text-sm leading-tight font-medium transition-colors",
                      status === s ? cn(KELAS_STATUS_ITEM[s], "border-transparent") : "border-input bg-background hover:bg-muted",
                    )}
                  >
                    {LABEL_STATUS_ITEM[s]}
                  </button>
                ))}
              </div>
              {koreksi && (
                <button
                  type="button"
                  onClick={() => setStatus("belum")}
                  aria-pressed={status === "belum"}
                  disabled={sibuk}
                  className={cn(
                    "min-h-11 w-full rounded-lg border-2 px-3 text-sm",
                    status === "belum" ? "border-primary bg-muted font-medium" : "border-dashed border-input text-muted-foreground",
                  )}
                >
                  Kosongkan hasil (kembali ke Belum)
                </button>
              )}
              {galat.status && <p className="text-sm text-destructive">{galat.status}</p>}
            </fieldset>

            {status !== "belum" && (
              <>
                <Field id="catatan" label="Catatan temuan" galat={galat.catatan}>
                  <Textarea
                    id="catatan"
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    rows={3}
                    maxLength={MAKS_CATATAN}
                    placeholder="mis. Display rokok kosong, pemilik minta kunjungan ulang"
                    disabled={sibuk}
                  />
                </Field>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Foto</p>
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border bg-muted">
                    {fotoTampil ? (
                      // eslint-disable-next-line @next/next/no-img-element -- blob lokal / presigned URL R2 berumur pendek
                      <img src={fotoTampil} alt="Foto cek outlet" className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                        <ImageOff className="size-7" /> Belum ada foto
                      </div>
                    )}
                    {(tahap === "kompres" || tahap === "unggah") && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 p-6">
                        <Loader2 className="size-6 animate-spin" />
                        <p className="text-sm">{tahap === "kompres" ? "Mengompres foto…" : "Mengunggah…"}</p>
                        {tahap === "unggah" && <Progress value={progres} className="w-full max-w-60" aria-label="Progres unggah" />}
                      </div>
                    )}
                  </div>
                  {r2Siap ? (
                    <>
                      <input
                        ref={input}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void ambilFoto(f);
                        }}
                      />
                      <Button type="button" variant="outline" className="h-11 w-full" onClick={() => input.current?.click()} disabled={sibuk}>
                        <Camera /> {fotoTampil ? "Ganti Foto" : "Ambil Foto"}
                      </Button>
                      <p className="text-xs text-muted-foreground">
                        {koreksi
                          ? "Foto koreksi jadi foto utama outlet hanya bila foto utama sekarang berasal dari hasil cek ini."
                          : "Foto langsung menjadi foto utama outlet."}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Penyimpanan foto (Cloudflare R2) belum diatur.</p>
                  )}
                </div>
              </>
            )}

            {koreksi && (
              <Field id="alasan" label="Alasan koreksi" wajib galat={galat.alasan}>
                <Textarea
                  id="alasan"
                  value={alasan}
                  onChange={(e) => {
                    setAlasan(e.target.value);
                    setGalat((g) => ({ ...g, alasan: undefined }));
                  }}
                  rows={2}
                  maxLength={300}
                  placeholder="mis. Salah pilih status"
                  aria-invalid={galat.alasan ? true : undefined}
                  disabled={sibuk}
                />
              </Field>
            )}
          </>
        )}
      </div>

      {!terkunci && (
        <div className="sticky bottom-0 grid grid-cols-2 gap-2 border-t bg-background p-4">
          <Button type="button" variant="outline" className="h-11" onClick={onTutup} disabled={sibuk}>
            Batal
          </Button>
          <Button type="button" className="h-11" onClick={simpan} disabled={sibuk}>
            {(tahap === "gps" || tahap === "simpan") && <Loader2 className="animate-spin" />}
            {tahap === "gps" ? "Ambil lokasi…" : tahap === "simpan" ? "Menyimpan…" : koreksi ? "Simpan koreksi" : "Simpan"}
          </Button>
        </div>
      )}
    </>
  );
}
