"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { periksaQty, saringQty, teksKeQty } from "@/lib/validasi/bon-stok";

const JEDA_MS = 500;
const TAMPIL_CENTANG_MS = 2000;

type Status = "diam" | "menunggu" | "menyimpan" | "ok" | "galat";
type HasilSimpan = { ok: true } | { ok: false; pesan: string };

type Props = {
  /** Nilai tersimpan; pemanggil memperbaruinya di dalam `simpan` setelah server menerima. */
  nilai: number | null;
  simpan: (nilai: number | null) => Promise<HasilSimpan>;
  label: string;
  /** Kolom tetap untuk Enter: pindah ke sel berikutnya dalam kolom yang sama. */
  kolom: string;
  /** Isian kosong berarti 0 (dan 0 tampil kosong), bukan null. */
  kosongNol?: boolean;
  disabled?: boolean;
  className?: string;
};

function keTeks(nilai: number | null, kosongNol: boolean): string {
  return nilai == null || (kosongNol && nilai === 0) ? "" : String(nilai);
}

/** Enter/Shift+Enter: sel berikutnya/sebelumnya di kolom ini, lalu lanjut ke kolom lain. Sel tersembunyi & nonaktif dilewati. */
function pindahFokus(el: HTMLInputElement, arah: 1 | -1) {
  const grid = el.closest("[data-grid-sel]");
  if (!grid) return;
  const sel = [...grid.querySelectorAll<HTMLInputElement>("input[data-kolom]")].filter((i) => !i.disabled && i.offsetParent !== null);
  const urutan = [...new Set(sel.map((i) => i.dataset.kolom))].flatMap((k) => sel.filter((i) => i.dataset.kolom === k));
  urutan[urutan.indexOf(el) + arah]?.focus();
}

/**
 * Input angka simpan otomatis: blur/Enter/Tab → jeda ±500 ms → simpan. Tanpa render ulang halaman.
 * Ditolak server: pesan tampil dan isian kembali ke nilai tersimpan.
 * Dibungkus elemen `data-grid-sel` agar Enter bisa berpindah sel.
 */
export function SelAngkaOtomatis({ nilai, simpan, label, kolom, kosongNol = false, disabled, className }: Props) {
  const [teks, setTeks] = useState(() => keTeks(nilai, kosongNol));
  const [status, setStatus] = useState<Status>("diam");
  const [pesan, setPesan] = useState<string | null>(null);
  const [diedit, setDiedit] = useState(false);
  const [nilaiLama, setNilaiLama] = useState(nilai);

  // Nilai berubah dari luar (sel kembar di tampilan HP/desktop, atau setelah simpan).
  if (nilai !== nilaiLama) {
    setNilaiLama(nilai);
    if (!diedit) setTeks(keTeks(nilai, kosongNol));
  }

  const nilaiRef = useRef(nilai);
  const teksRef = useRef(teks);
  const simpanRef = useRef(simpan);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerCentang = useRef<ReturnType<typeof setTimeout> | null>(null);
  const berjalan = useRef(false);
  const adaAntrean = useRef(false);

  useEffect(() => {
    nilaiRef.current = nilai;
    simpanRef.current = simpan;
  });

  const baca = useCallback((t: string): number | null => {
    const n = teksKeQty(t);
    return n === null && kosongNol ? 0 : n;
  }, [kosongNol]);

  const kirim = useCallback(async () => {
    if (berjalan.current) {
      adaAntrean.current = true;
      return;
    }
    berjalan.current = true;
    // Satu sel satu permintaan; isian yang berubah selama menyimpan dikirim setelahnya.
    do {
      adaAntrean.current = false;
      const teksKirim = teksRef.current;
      const baru = baca(teksKirim);
      if (baru === nilaiRef.current) {
        setStatus("diam");
        continue;
      }
      setStatus("menyimpan");
      let hasil: HasilSimpan;
      try {
        hasil = await simpanRef.current(baru);
      } catch {
        hasil = { ok: false, pesan: "Tidak tersambung ke server. Nilai dikembalikan." };
      }

      if (hasil.ok) {
        nilaiRef.current = baru;
        setStatus("ok");
        setPesan(null);
        if (timerCentang.current) clearTimeout(timerCentang.current);
        timerCentang.current = setTimeout(() => setStatus((s) => (s === "ok" ? "diam" : s)), TAMPIL_CENTANG_MS);
      } else {
        toast.error(`${label}: ${hasil.pesan}`, { duration: 10000 });
        setStatus("galat");
        setPesan(hasil.pesan);
        // Nilai ditolak dikembalikan, kecuali sudah diketik ulang.
        if (teksRef.current === teksKirim) {
          const lama = keTeks(nilaiRef.current, kosongNol);
          teksRef.current = lama;
          setTeks(lama);
        }
      }
    } while (adaAntrean.current);
    berjalan.current = false;
  }, [baca, kosongNol, label]);

  const jadwalkan = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setDiedit(false);
    const baru = baca(teksRef.current);
    const galat = baru === null ? null : periksaQty(baru);
    if (galat) {
      toast.error(`${label}: ${galat.toLowerCase()}.`);
      setStatus("galat");
      setPesan(galat);
      const lama = keTeks(nilaiRef.current, kosongNol);
      teksRef.current = lama;
      setTeks(lama);
      return;
    }
    if (baru === nilaiRef.current) {
      if (!berjalan.current) setStatus((s) => (s === "menunggu" ? "diam" : s));
      return;
    }
    setStatus("menunggu");
    timer.current = setTimeout(() => {
      timer.current = null;
      void kirim();
    }, JEDA_MS);
  }, [baca, kirim, kosongNol, label]);

  // Pindah tab/halaman saat masih menunggu jeda: langsung dikirim.
  useEffect(() => {
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void kirim();
      }
      if (timerCentang.current) clearTimeout(timerCentang.current);
    };
  }, [kirim]);

  // Peringatan saat menutup halaman selama belum tersimpan.
  const sibuk = status === "menunggu" || status === "menyimpan";
  useEffect(() => {
    if (!sibuk) return;
    const cegah = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", cegah);
    return () => window.removeEventListener("beforeunload", cegah);
  }, [sibuk]);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Input
        inputMode="numeric"
        value={teks}
        data-kolom={kolom}
        onChange={(e) => {
          const t = saringQty(e.target.value);
          teksRef.current = t;
          setTeks(t);
          setDiedit(true);
          setPesan(null);
        }}
        onFocus={(e) => e.target.select()}
        onBlur={jadwalkan}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          jadwalkan();
          pindahFokus(e.currentTarget, e.shiftKey ? -1 : 1);
        }}
        placeholder={kosongNol ? "0" : "—"}
        aria-label={label}
        aria-invalid={status === "galat"}
        title={pesan ?? undefined}
        disabled={disabled}
        className="h-9 w-16 min-w-0 px-2 text-right tabular-nums"
      />
      <span className="inline-flex size-3.5 shrink-0 items-center justify-center" role="status" title={pesan ?? undefined}>
        {sibuk && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Menyimpan" />}
        {status === "ok" && <Check className="size-3.5 text-success" aria-label="Tersimpan" />}
        {status === "galat" && <CircleAlert className="size-3.5 text-destructive" aria-label={pesan ?? "Gagal disimpan"} />}
      </span>
    </div>
  );
}
