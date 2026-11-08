"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LABEL_TABEL } from "@/lib/audit/label";

const SEMUA = "__semua";

// Filter di URL (tabel, oleh, dari, sampai, cari). Mengubah filter kembali ke halaman 1; tab tetap.
export function FilterAudit({ pengubah }: { pengubah: { id: string; nama: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const param = useSearchParams();
  const [sedang, mulai] = useTransition();
  const [cari, setCari] = useState(param.get("cari") ?? "");

  const tabel = param.get("tabel") ?? "";
  const oleh = param.get("oleh") ?? "";
  const dari = param.get("dari") ?? "";
  const sampai = param.get("sampai") ?? "";

  function ubah(nilai: Record<string, string | null>) {
    const baru = new URLSearchParams(param.toString());
    for (const [k, v] of Object.entries(nilai)) {
      if (v) baru.set(k, v);
      else baru.delete(k);
    }
    baru.delete("hal");
    const qs = baru.toString();
    mulai(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  // Pencarian ditunda 400 ms setelah berhenti mengetik.
  useEffect(() => {
    const sekarang = param.get("cari") ?? "";
    if (cari.trim() === sekarang) return;
    const t = setTimeout(() => ubah({ cari: cari.trim() || null }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cari]);

  const adaFilter = !!(tabel || oleh || dari || sampai || cari);

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-end">
      <div className="relative lg:w-64">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari ID record atau alasan"
          aria-label="Cari ID record atau alasan"
          className="h-11 pl-9 md:h-9"
          maxLength={100}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 md:flex">
        <Select value={tabel || SEMUA} onValueChange={(v) => ubah({ tabel: v === SEMUA ? null : v })}>
          <SelectTrigger className="h-11 w-full md:h-9 md:w-48" aria-label="Filter tabel">
            <SelectValue placeholder="Tabel" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua tabel</SelectItem>
            {Object.entries(LABEL_TABEL).map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={oleh || SEMUA} onValueChange={(v) => ubah({ oleh: v === SEMUA ? null : v })}>
          <SelectTrigger className="h-11 w-full md:h-9 md:w-44" aria-label="Filter pengubah">
            <SelectValue placeholder="Pengubah" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua pengubah</SelectItem>
            {pengubah.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.nama}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2 md:flex md:items-end">
        <div className="space-y-1">
          <Label htmlFor="audit-dari" className="text-xs text-muted-foreground">
            Dari
          </Label>
          <Input
            id="audit-dari"
            type="date"
            value={dari}
            max={sampai || undefined}
            onChange={(e) => ubah({ dari: e.target.value || null })}
            className="h-11 md:h-9 md:w-40"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-sampai" className="text-xs text-muted-foreground">
            Sampai
          </Label>
          <Input
            id="audit-sampai"
            type="date"
            value={sampai}
            min={dari || undefined}
            onChange={(e) => ubah({ sampai: e.target.value || null })}
            className="h-11 md:h-9 md:w-40"
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        {adaFilter && (
          <Button
            variant="ghost"
            className="h-11 md:h-9"
            onClick={() => {
              setCari("");
              ubah({ tabel: null, oleh: null, dari: null, sampai: null, cari: null });
            }}
          >
            <X /> Hapus filter
          </Button>
        )}
        {sedang && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Memuat" />}
      </div>
    </div>
  );
}
