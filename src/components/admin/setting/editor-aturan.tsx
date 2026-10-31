"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { InputRupiah } from "@/components/admin/produk/bagian-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatRupiah } from "@/lib/format";
import { skemaAturanInsentif, type AturanKpi, type InputAturanInsentif } from "@/lib/validasi/setting";
import { INFO_KPI, KODE_KPI, type KodeKpi } from "@/lib/validasi/target";

export type PetaAturan = Record<KodeKpi, AturanKpi>;

type Props = {
  idPrefix: string;
  awal: PetaAturan;
  /** Aturan default, untuk menandai KPI yang menimpa default (mode periode). */
  pembanding?: PetaAturan;
  bacaSaja?: boolean;
  labelSimpan?: string;
  /** Aturan belum tersimpan (dibuat dari default): boleh disimpan walau belum diubah. */
  baru?: boolean;
  /** Mengembalikan true bila tersimpan. */
  onSimpan?: (aturan: InputAturanInsentif["aturan"]) => Promise<boolean>;
};

type Isian = Record<KodeKpi, { nominal: string; is_penentu: boolean }>;

const keIsian = (p: PetaAturan): Isian =>
  Object.fromEntries(KODE_KPI.map((k) => [k, { nominal: String(p[k].nominal), is_penentu: p[k].is_penentu }])) as Isian;

export function EditorAturan({ idPrefix, awal, pembanding, bacaSaja, labelSimpan = "Simpan", baru, onSimpan }: Props) {
  const [isian, setIsian] = useState<Isian>(() => keIsian(awal));
  const [galat, setGalat] = useState<string | null>(null);
  const [sedangProses, mulai] = useTransition();

  const total = KODE_KPI.reduce((s, k) => s + (Number(isian[k].nominal) || 0), 0);
  const adaPenentu = KODE_KPI.some((k) => isian[k].is_penentu);
  const berubah = KODE_KPI.some((k) => Number(isian[k].nominal) !== awal[k].nominal || isian[k].is_penentu !== awal[k].is_penentu);

  function ubah(k: KodeKpi, v: Partial<Isian[KodeKpi]>) {
    setIsian((s) => ({ ...s, [k]: { ...s[k], ...v } }));
    setGalat(null);
  }

  function simpan() {
    if (!onSimpan) return;
    const aturan = KODE_KPI.map((k) => ({ kpi: k, nominal: isian[k].nominal, is_penentu: isian[k].is_penentu }));
    const cek = skemaAturanInsentif.safeParse({ periode_id: null, aturan });
    if (!cek.success) {
      setGalat(cek.error.issues[0]?.message ?? "Aturan tidak valid.");
      return;
    }
    mulai(async () => {
      await onSimpan(aturan);
    });
  }

  return (
    <div className="space-y-3">
      <div className="divide-y rounded-lg border bg-background">
        <div className="hidden grid-cols-[1fr_12rem_9rem] gap-3 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid">
          <span>KPI</span>
          <span>Nominal insentif</span>
          <span>KPI penentu lolos</span>
        </div>
        {KODE_KPI.map((k) => {
          const menimpa =
            pembanding && (Number(isian[k].nominal) !== pembanding[k].nominal || isian[k].is_penentu !== pembanding[k].is_penentu);
          return (
            <div key={k} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-3 py-2 sm:grid-cols-[1fr_12rem_9rem]">
              <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1">
                <span className="font-medium">{INFO_KPI[k].label}</span>
                {menimpa && <Badge className="bg-accent text-accent-foreground">Menimpa default</Badge>}
                {pembanding && (
                  <span className="text-xs text-muted-foreground">
                    default {formatRupiah(pembanding[k].nominal)}
                    {pembanding[k].is_penentu ? ", penentu" : ""}
                  </span>
                )}
              </div>
              {bacaSaja ? (
                <span className="tabular-nums">{formatRupiah(Number(isian[k].nominal))}</span>
              ) : (
                <InputRupiah id={`${idPrefix}-${k}`} nilai={isian[k].nominal} onUbah={(v) => ubah(k, { nominal: v })} disabled={sedangProses} />
              )}
              <label htmlFor={`${idPrefix}-${k}-penentu`} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  id={`${idPrefix}-${k}-penentu`}
                  checked={isian[k].is_penentu}
                  onCheckedChange={(v) => ubah(k, { is_penentu: v === true })}
                  disabled={bacaSaja || sedangProses}
                />
                Penentu
              </label>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 text-sm">
          <p>
            Total insentif maksimal per bulan:{" "}
            <span className="rounded bg-accent px-1.5 py-0.5 font-semibold text-accent-foreground tabular-nums">{formatRupiah(total)}</span>
          </p>
          {!adaPenentu && <p className="text-destructive">Minimal satu KPI penentu lolos.</p>}
          {galat && <p className="text-destructive">{galat}</p>}
        </div>
        {!bacaSaja && onSimpan && (
          <Button onClick={simpan} disabled={sedangProses || (!berubah && !baru) || !adaPenentu} className="h-10">
            {sedangProses && <Loader2 className="animate-spin" />}
            {labelSimpan}
          </Button>
        )}
      </div>
    </div>
  );
}
