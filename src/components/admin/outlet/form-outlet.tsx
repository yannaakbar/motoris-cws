"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, Loader2, Navigation, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { simpanOutlet } from "@/app/admin/outlet/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { galatPerField, type GalatField } from "@/lib/validasi/auth";
import { skemaOutlet, urlArahGoogleMaps, type DetailOutlet, type InputOutlet } from "@/lib/validasi/outlet";
import { ambilLokasiHp } from "./lokasi-hp";
import { PilihTitikDinamis } from "./peta-dinamis";

function nilaiAwal(o: DetailOutlet | null): InputOutlet {
  return {
    nama_outlet: o?.nama_outlet ?? "",
    kode_outlet: o?.kode_outlet ?? "",
    zona: o?.zona ?? "",
    sektor: o?.sektor ?? "",
    alamat_outlet: o?.alamat_outlet ?? "",
    lat: o?.lat != null ? String(o.lat) : "",
    lng: o?.lng != null ? String(o.lng) : "",
  };
}

const keAngka = (v: string) => {
  const n = Number(v.trim().replace(",", "."));
  return v.trim() !== "" && Number.isFinite(n) ? n : null;
};

export function FormOutlet({
  outlet,
  saranZona,
  saranSektor,
}: {
  /** null = tambah outlet baru */
  outlet: DetailOutlet | null;
  saranZona: string[];
  saranSektor: string[];
}) {
  const router = useRouter();
  const [nilai, setNilai] = useState<InputOutlet>(() => nilaiAwal(outlet));
  const [galat, setGalat] = useState<GalatField>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [sedang, mulai] = useTransition();
  const [cariLokasi, setCariLokasi] = useState(false);
  const [akurasi, setAkurasi] = useState<number | null>(null);

  function ubah<K extends keyof InputOutlet>(kunci: K, v: InputOutlet[K]) {
    setNilai((n) => ({ ...n, [kunci]: v }));
    if (galat[kunci]) setGalat((g) => ({ ...g, [kunci]: undefined }));
  }

  function setTitik(lat: number | null, lng: number | null) {
    setNilai((n) => ({ ...n, lat: lat === null ? "" : String(lat), lng: lng === null ? "" : String(lng) }));
    setGalat((g) => ({ ...g, lat: undefined, lng: undefined }));
  }

  async function lokasiHp() {
    setCariLokasi(true);
    try {
      const l = await ambilLokasiHp();
      setTitik(Math.round(l.lat * 1e6) / 1e6, Math.round(l.lng * 1e6) / 1e6);
      setAkurasi(Math.round(l.akurasi));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCariLokasi(false);
    }
  }

  function kirim(e: React.FormEvent) {
    e.preventDefault();
    const cek = skemaOutlet.safeParse(nilai);
    if (!cek.success) {
      setGalat(galatPerField(cek.error.issues));
      setPesan("Periksa kembali isian form.");
      return;
    }
    setPesan(null);
    mulai(async () => {
      const hasil = await simpanOutlet(outlet?.id ?? null, nilai);
      if (!hasil.ok) {
        setPesan(hasil.pesan);
        setGalat(hasil.galat ?? {});
        return;
      }
      toast.success(hasil.pesan);
      if (!outlet && hasil.id) router.push(`/admin/outlet/${hasil.id}`);
      else router.refresh();
    });
  }

  const lat = keAngka(nilai.lat);
  const lng = keAngka(nilai.lng);
  const adaTitik = lat !== null && lng !== null;

  const input = (kunci: keyof InputOutlet, props: React.ComponentProps<typeof Input> = {}) => (
    <Input
      id={kunci}
      value={nilai[kunci]}
      onChange={(e) => ubah(kunci, e.target.value)}
      aria-invalid={galat[kunci] ? true : undefined}
      aria-describedby={galat[kunci] ? `${kunci}-galat` : undefined}
      className="h-11 md:h-10"
      autoComplete="off"
      disabled={sedang}
      {...props}
    />
  );

  return (
    <form onSubmit={kirim} noValidate className="space-y-5">
      {pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{pesan}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="nama_outlet" label="Nama outlet" wajib galat={galat.nama_outlet} className="sm:col-span-2">
          {input("nama_outlet", { maxLength: 200 })}
        </Field>
        <Field id="kode_outlet" label="Kode outlet" galat={galat.kode_outlet} bantuan="Opsional, harus unik.">
          {input("kode_outlet", { maxLength: 50 })}
        </Field>
        <Field id="zona" label="Zona" galat={galat.zona}>
          {input("zona", { list: "saran-zona", maxLength: 100 })}
          <datalist id="saran-zona">
            {saranZona.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Field>
        <Field id="sektor" label="Sektor" galat={galat.sektor}>
          {input("sektor", { list: "saran-sektor", maxLength: 100 })}
          <datalist id="saran-sektor">
            {saranSektor.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field id="alamat_outlet" label="Alamat" galat={galat.alamat_outlet} className="sm:col-span-2">
          <Textarea
            id="alamat_outlet"
            value={nilai.alamat_outlet}
            onChange={(e) => ubah("alamat_outlet", e.target.value)}
            rows={2}
            maxLength={500}
            disabled={sedang}
            aria-invalid={galat.alamat_outlet ? true : undefined}
          />
        </Field>
      </div>

      <fieldset className="space-y-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Titik GPS</legend>
        <p className="text-xs text-muted-foreground">
          Ambil dari lokasi HP saat berada di outlet, atau ketuk/geser penanda di peta. Wajib untuk outlet yang akan masuk daftar cek.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" className="h-11" onClick={lokasiHp} disabled={sedang || cariLokasi}>
            {cariLokasi ? <Loader2 className="animate-spin" /> : <Crosshair />} Ambil lokasi HP
          </Button>
          {adaTitik && (
            <>
              <Button asChild type="button" variant="outline" className="h-11">
                <a href={urlArahGoogleMaps(lat, lng)} target="_blank" rel="noreferrer">
                  <Navigation /> Arah di Google Maps
                </a>
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11 text-destructive"
                onClick={() => {
                  setTitik(null, null);
                  setAkurasi(null);
                }}
                disabled={sedang}
              >
                <Trash2 /> Hapus titik
              </Button>
            </>
          )}
        </div>
        {akurasi !== null && (
          <p className={akurasi > 50 ? "text-xs text-warning" : "text-xs text-muted-foreground"}>
            Akurasi lokasi HP ±{akurasi} m{akurasi > 50 ? " — kurang akurat, periksa posisi penanda di peta." : "."}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field id="lat" label="Latitude" galat={galat.lat}>
            {input("lat", { inputMode: "decimal", placeholder: "-6.97xxxx" })}
          </Field>
          <Field id="lng" label="Longitude" galat={galat.lng}>
            {input("lng", { inputMode: "decimal", placeholder: "108.48xxxx" })}
          </Field>
        </div>
        <PilihTitikDinamis lat={lat} lng={lng} onUbah={(a, b) => setTitik(a, b)} nonaktif={sedang} />
      </fieldset>

      <div className="flex justify-end">
        <Button type="submit" disabled={sedang} className="h-11 w-full sm:w-auto">
          {sedang && <Loader2 className="animate-spin" />}
          {outlet ? "Simpan perubahan" : "Tambah outlet"}
        </Button>
      </div>
    </form>
  );
}
