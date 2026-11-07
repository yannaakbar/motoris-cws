"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { InfoOutlet } from "@/lib/validasi/outlet";

const SEMUA = "__semua";

// Filter disimpan di URL (zona, sektor, status, cari) agar daftar & peta memakai filter yang sama
// dan halaman bisa dibagikan/dimuat ulang. Mengubah filter mengembalikan ke halaman 1.
export function FilterOutlet({ info }: { info: InfoOutlet }) {
  const router = useRouter();
  const pathname = usePathname();
  const param = useSearchParams();
  const [sedang, mulai] = useTransition();
  const [cari, setCari] = useState(param.get("cari") ?? "");

  const zona = param.get("zona") ?? "";
  const sektor = param.get("sektor") ?? "";
  const status = param.get("status") ?? "";

  const pilihanSektor = useMemo(() => {
    const daftar = info.sektor.filter((s) => !zona || s.zona === zona).map((s) => s.sektor);
    return [...new Set(daftar)].sort((a, b) => a.localeCompare(b, "id"));
  }, [info.sektor, zona]);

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

  const adaFilter = !!(zona || sektor || status || cari);

  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
      <div className="relative md:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari nama atau kode outlet"
          aria-label="Cari nama atau kode outlet"
          className="h-11 pl-9 md:h-9"
          maxLength={100}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 md:flex">
        <Select value={zona || SEMUA} onValueChange={(v) => ubah({ zona: v === SEMUA ? null : v, sektor: null })}>
          <SelectTrigger className="h-11 w-full md:h-9 md:w-40" aria-label="Filter zona">
            <SelectValue placeholder="Zona" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua zona</SelectItem>
            {info.zona.map((z) => (
              <SelectItem key={z} value={z}>
                {z}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sektor || SEMUA} onValueChange={(v) => ubah({ sektor: v === SEMUA ? null : v })}>
          <SelectTrigger className="h-11 w-full md:h-9 md:w-40" aria-label="Filter sektor">
            <SelectValue placeholder="Sektor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua sektor</SelectItem>
            {pilihanSektor.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status || SEMUA} onValueChange={(v) => ubah({ status: v === SEMUA ? null : v })}>
          <SelectTrigger className="h-11 w-full md:h-9 md:w-36" aria-label="Filter status">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua status</SelectItem>
            <SelectItem value="aktif">Aktif</SelectItem>
            <SelectItem value="nonaktif">Nonaktif</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-2">
        {adaFilter && (
          <Button
            variant="ghost"
            className="h-11 md:h-9"
            onClick={() => {
              setCari("");
              ubah({ zona: null, sektor: null, status: null, cari: null });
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
