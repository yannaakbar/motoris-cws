"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buatDaftarCek, tambahOutletCek } from "@/app/admin/cek-outlet/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BATAS_OUTLET_CEK, skemaDaftarCek } from "@/lib/validasi/cek-outlet";
import type { InfoOutlet } from "@/lib/validasi/outlet";
import { PemilihOutlet, type OutletTerpilih } from "./pemilih-outlet";

/** Bar bawah lengket: jumlah terpilih + tombol simpan (target sentuh 44 px). */
function BarSimpan({ jumlah, batas, label, sedang, onSimpan }: { jumlah: number; batas: number; label: string; sedang: boolean; onSimpan: () => void }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur md:mx-0 md:rounded-lg md:border">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">
          <span className="font-semibold tabular-nums">{jumlah}</span>
          <span className="text-muted-foreground"> / {batas} outlet terpilih</span>
        </p>
        <Button type="button" className="h-11" onClick={onSimpan} disabled={sedang || jumlah === 0}>
          {sedang && <Loader2 className="animate-spin" />} {label}
        </Button>
      </div>
    </div>
  );
}

export function FormBuatCek({ info, hariIni }: { info: InfoOutlet; hariIni: string }) {
  const router = useRouter();
  const [nama, setNama] = useState("");
  const [tanggal, setTanggal] = useState(hariIni);
  const [galat, setGalat] = useState<{ nama?: string; tanggal_rencana?: string }>({});
  const [terpilih, setTerpilih] = useState<Map<string, OutletTerpilih>>(new Map());
  const [sedang, mulai] = useTransition();

  function simpan() {
    const cek = skemaDaftarCek.safeParse({ nama, tanggal_rencana: tanggal });
    if (!cek.success) {
      const g: typeof galat = {};
      for (const i of cek.error.issues) g[i.path[0] as keyof typeof galat] ??= i.message;
      setGalat(g);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    mulai(async () => {
      const h = await buatDaftarCek(cek.data, [...terpilih.keys()]);
      if (!h.ok) {
        toast.error(h.pesan);
        return;
      }
      toast.success(h.pesan);
      router.push(`/admin/cek-outlet/${h.id}`);
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <Field id="nama" label="Nama daftar" wajib galat={galat.nama}>
          <Input
            id="nama"
            value={nama}
            onChange={(e) => {
              setNama(e.target.value);
              setGalat((g) => ({ ...g, nama: undefined }));
            }}
            maxLength={100}
            placeholder="mis. Cek Sektor Cilimus"
            className="h-11"
            aria-invalid={galat.nama ? true : undefined}
          />
        </Field>
        <Field id="tanggal" label="Tanggal rencana" wajib galat={galat.tanggal_rencana}>
          <Input
            id="tanggal"
            type="date"
            value={tanggal}
            onChange={(e) => {
              setTanggal(e.target.value);
              setGalat((g) => ({ ...g, tanggal_rencana: undefined }));
            }}
            className="h-11"
            aria-invalid={galat.tanggal_rencana ? true : undefined}
          />
        </Field>
      </div>
      <PemilihOutlet info={info} terpilih={terpilih} onUbah={setTerpilih} batas={BATAS_OUTLET_CEK} />
      <BarSimpan jumlah={terpilih.size} batas={BATAS_OUTLET_CEK} label="Buat daftar" sedang={sedang} onSimpan={simpan} />
    </div>
  );
}

export function FormTambahOutlet({ cekId, info, sudahAda }: { cekId: string; info: InfoOutlet; sudahAda: string[] }) {
  const router = useRouter();
  const [terpilih, setTerpilih] = useState<Map<string, OutletTerpilih>>(new Map());
  const [terkunci] = useState<ReadonlySet<string>>(() => new Set(sudahAda));
  const [sedang, mulai] = useTransition();
  const sisa = Math.max(0, BATAS_OUTLET_CEK - sudahAda.length);

  function simpan() {
    mulai(async () => {
      const h = await tambahOutletCek(cekId, [...terpilih.keys()]);
      if (!h.ok) {
        toast.error(h.pesan);
        return;
      }
      toast.success(h.pesan);
      router.push(`/admin/cek-outlet/${cekId}?tab=daftar`);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Daftar berisi {sudahAda.length} outlet; bisa ditambah {sisa} lagi. Outlet baru ditaruh di akhir urutan.
      </p>
      <PemilihOutlet info={info} terpilih={terpilih} onUbah={setTerpilih} terkunci={terkunci} batas={sisa} />
      <BarSimpan jumlah={terpilih.size} batas={sisa} label="Tambahkan" sedang={sedang} onSimpan={simpan} />
    </div>
  );
}
