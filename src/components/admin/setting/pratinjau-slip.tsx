"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { pratinjauSlip, type HasilPratinjau } from "@/app/admin/setting/actions";
import { Field } from "@/components/admin/produk/bagian-form";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { skemaPratinjau, type InputNilaiGaji, type InputPratinjau, type KomponenSlip } from "@/lib/validasi/setting";

type Props = { idPrefix: string } & ({ parameterId: string; nilai?: never } | { parameterId?: never; nilai: InputNilaiGaji });

const BARIS: { kunci: keyof KomponenSlip; label: string; total?: boolean }[] = [
  { kunci: "gaji_pokok", label: "Gaji pokok (tarif × HK)" },
  { kunci: "uang_bensin", label: "Uang bensin (tarif × HK)" },
  { kunci: "uang_makan", label: "Uang makan (tarif × HK)" },
  { kunci: "tunjangan_tetap", label: "Tunjangan tetap" },
  { kunci: "total_penerimaan", label: "Penerimaan (tanpa insentif)", total: true },
  { kunci: "bpjs_tk", label: "BPJS Ketenagakerjaan" },
  { kunci: "bpjs_kes", label: "BPJS Kesehatan" },
  { kunci: "jaminan", label: "Jaminan" },
  { kunci: "biaya_transfer", label: "Biaya transfer" },
  { kunci: "total_potongan", label: "Potongan (tanpa PPh 21)", total: true },
];

// Komponen slip dihitung server (public.pratinjau_slip / pratinjau_slip_nilai), bukan di client.
export function PratinjauSlip({ idPrefix, parameterId, nilai }: Props) {
  const [hk, setHk] = useState("20");
  const [bankBca, setBankBca] = useState(true);
  const [hasil, setHasil] = useState<{ kunci: string; isi: HasilPratinjau } | null>(null);

  const input: InputPratinjau = parameterId ? { parameter_id: parameterId, hk_aktual: hk, bank_bca: bankBca } : { nilai, hk_aktual: hk, bank_bca: bankBca };
  const kunci = JSON.stringify(input);
  const cek = useMemo(() => skemaPratinjau.safeParse(JSON.parse(kunci)), [kunci]);

  useEffect(() => {
    if (!cek.success) return;
    let batal = false;
    const t = setTimeout(async () => {
      const isi = await pratinjauSlip(JSON.parse(kunci) as InputPratinjau);
      if (!batal) setHasil({ kunci, isi });
    }, 400);
    return () => {
      batal = true;
      clearTimeout(t);
    };
  }, [kunci, cek.success]);

  const memuat = cek.success && hasil?.kunci !== kunci;
  const komponen = hasil?.isi.ok ? hasil.isi.komponen : null;
  const pesanGalat = !cek.success
    ? nilai
      ? "Lengkapi isian parameter dan HK aktual untuk melihat pratinjau."
      : (cek.error.issues[0]?.message ?? "HK aktual tidak valid.")
    : hasil && !hasil.isi.ok && hasil.kunci === kunci
      ? hasil.isi.pesan
      : null;

  return (
    <div className="space-y-3 rounded-lg border bg-muted/40 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field id={`${idPrefix}-hk`} label="HK aktual" className="w-24">
          <Input
            id={`${idPrefix}-hk`}
            value={hk}
            onChange={(e) => setHk(e.target.value.replace(/\D/g, "").slice(0, 2))}
            inputMode="numeric"
            className="h-10 bg-background tabular-nums"
          />
        </Field>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Bank</p>
          <div className="inline-flex rounded-md border bg-background p-0.5" role="radiogroup" aria-label="Bank penerima">
            {[
              { v: true, label: "BCA" },
              { v: false, label: "Bukan BCA" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={bankBca === o.v}
                onClick={() => setBankBca(o.v)}
                className={cn(
                  "h-9 rounded px-3 text-sm font-medium transition-colors",
                  bankBca === o.v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        {memuat && <Loader2 className="mb-2.5 size-4 animate-spin text-muted-foreground" aria-label="Menghitung" />}
      </div>

      {pesanGalat ? (
        <p className="text-sm text-muted-foreground">{pesanGalat}</p>
      ) : (
        komponen && (
          <dl className={cn("space-y-1 text-sm", memuat && "opacity-60")}>
            {BARIS.map((b) => (
              <div key={b.kunci} className={cn("flex justify-between gap-4", b.total && "border-t pt-1 font-medium")}>
                <dt className={b.total ? undefined : "text-muted-foreground"}>{b.label}</dt>
                <dd className="tabular-nums">{formatRupiah(komponen[b.kunci] as number)}</dd>
              </div>
            ))}
            <div className="mt-2 flex justify-between gap-4 rounded-md bg-accent px-2 py-1.5 font-semibold text-accent-foreground">
              <dt>Diterima (sebelum insentif &amp; PPh 21)</dt>
              <dd className="tabular-nums">{formatRupiah(komponen.diterima)}</dd>
            </div>
          </dl>
        )
      )}
      <p className="text-xs text-muted-foreground">BPJS = persen × dasar upah, dibulatkan biasa ke Rupiah. Biaya transfer hanya untuk bank selain BCA.</p>
    </div>
  );
}
