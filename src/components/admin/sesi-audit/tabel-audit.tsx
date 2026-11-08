"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ambilDetailAudit } from "@/app/admin/sesi-audit/actions";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWaktuWib, labelTabel } from "@/lib/audit/label";
import type { BarisAudit, HalamanAudit } from "@/lib/validasi/sesi-audit";
import { BadgeAksi } from "./badge-aksi";
import { SheetDetailAudit, type KeadaanDetail } from "./sheet-detail-audit";

function Record({ b }: { b: BarisAudit }) {
  return b.label ? (
    <span>{b.label}</span>
  ) : (
    <span className="font-mono text-xs text-muted-foreground">{b.record_id ?? "—"}</span>
  );
}

function Aksi({ b }: { b: BarisAudit }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <BadgeAksi aksi={b.aksi} />
      {b.jumlah_kolom_berubah !== null && (
        <span className="text-xs text-muted-foreground tabular-nums">{b.jumlah_kolom_berubah} kolom</span>
      )}
    </span>
  );
}

/** Tabel audit (desktop) + kartu (HP), paginasi server. Klik baris → sheet detail. */
export function TabelAudit({
  data,
  hal,
  perHal,
  urlSebelum,
  urlBerikut,
}: {
  data: HalamanAudit;
  hal: number;
  perHal: number;
  urlSebelum: string | null;
  urlBerikut: string | null;
}) {
  const [detail, setDetail] = useState<KeadaanDetail | null>(null);
  const urut = useRef(0);

  // Hanya jawaban permintaan terakhir yang dipakai (klik cepat beberapa baris).
  function setDipilih(id: number) {
    const ke = ++urut.current;
    setDetail({ id, status: "memuat" });
    ambilDetailAudit(id).then((h) => {
      if (urut.current !== ke) return;
      setDetail(h.ok ? { id, status: "ok", data: h.data } : { id, status: "gagal", pesan: h.pesan });
    });
  }
  const awal = data.total === 0 ? 0 : (hal - 1) * perHal + 1;
  const akhir = Math.min(hal * perHal, data.total);

  if (data.baris.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        {data.total === 0 ? "Tidak ada catatan audit yang cocok dengan filter." : "Halaman ini kosong."}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="hidden overflow-x-auto rounded-lg border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">Waktu</TableHead>
              <TableHead className="w-40">Tabel</TableHead>
              <TableHead>Record</TableHead>
              <TableHead className="w-32">Aksi</TableHead>
              <TableHead>Alasan</TableHead>
              <TableHead className="w-36">Pengubah</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.baris.map((b) => (
              <TableRow key={b.id} className="relative cursor-pointer">
                <TableCell className="text-xs tabular-nums">
                  <button
                    type="button"
                    className="text-left after:absolute after:inset-0 hover:underline"
                    onClick={() => setDipilih(b.id)}
                  >
                    {formatWaktuWib(b.waktu)}
                  </button>
                </TableCell>
                <TableCell className="text-sm">{labelTabel(b.tabel)}</TableCell>
                <TableCell className="max-w-64 truncate text-sm">
                  <Record b={b} />
                </TableCell>
                <TableCell>
                  <Aksi b={b} />
                </TableCell>
                <TableCell className="max-w-64 truncate text-sm text-muted-foreground" title={b.alasan ?? undefined}>
                  {b.alasan ?? "—"}
                </TableCell>
                <TableCell className="truncate text-sm">{b.nama_pengubah ?? "Sistem"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="space-y-2 md:hidden">
        {data.baris.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              onClick={() => setDipilih(b.id)}
              className="block min-h-11 w-full rounded-lg border p-3 text-left active:bg-muted"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{labelTabel(b.tabel)}</p>
                  <p className="truncate text-sm">
                    <Record b={b} />
                  </p>
                </div>
                <Aksi b={b} />
              </div>
              {b.alasan && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{b.alasan}</p>}
              <p className="mt-1 text-xs text-muted-foreground">
                {formatWaktuWib(b.waktu)} · {b.nama_pengubah ?? "Sistem"}
              </p>
            </button>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground tabular-nums">
          {awal.toLocaleString("id-ID")}–{akhir.toLocaleString("id-ID")} dari {data.total.toLocaleString("id-ID")}
        </p>
        <div className="flex items-center gap-1">
          {urlSebelum ? (
            <Button asChild variant="outline" size="icon" className="size-11 md:size-9">
              <Link href={urlSebelum} scroll={false} aria-label="Halaman sebelumnya">
                <ChevronLeft />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="icon" className="size-11 md:size-9" disabled aria-label="Halaman sebelumnya">
              <ChevronLeft />
            </Button>
          )}
          {urlBerikut ? (
            <Button asChild variant="outline" size="icon" className="size-11 md:size-9">
              <Link href={urlBerikut} scroll={false} aria-label="Halaman berikutnya">
                <ChevronRight />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="icon" className="size-11 md:size-9" disabled aria-label="Halaman berikutnya">
              <ChevronRight />
            </Button>
          )}
        </div>
      </div>

      <SheetDetailAudit
        key={detail?.id ?? "tutup"}
        keadaan={detail}
        onTutup={() => {
          urut.current++;
          setDetail(null);
        }}
      />
    </div>
  );
}
