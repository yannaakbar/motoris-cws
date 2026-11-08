"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, RefreshCw, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ringkasPerangkat } from "@/lib/sesi/perangkat";
import type { BarisSesi } from "@/lib/validasi/sesi-audit";
import { DialogPaksaLogout, type TargetPaksa } from "./dialog-paksa-logout";
import { jamWib, waktuRelatif } from "./waktu";

const JEDA_SEGARKAN_MS = 60_000;
const JEDA_JAM_MS = 30_000;

function BadgePeran({ s }: { s: BarisSesi }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge variant={s.role === "admin" ? "default" : "outline"}>{s.role === "admin" ? "Admin" : "Motoris"}</Badge>
      {s.sesi_saya && <Badge className="bg-accent text-accent-foreground">Sesi saya</Badge>}
    </span>
  );
}

/** Daftar sesi aktif. Segar otomatis tiap 60 detik saat tab terlihat (tanpa Realtime) + tombol Muat ulang. */
export function TabSesi({ sesi, dimuatPada }: { sesi: BarisSesi[]; dimuatPada: string }) {
  const router = useRouter();
  const [memuat, mulai] = useTransition();
  // Mulai dari jam server agar render server = render pertama klien (tanpa hydration mismatch).
  const [detik, setDetik] = useState(() => new Date(dimuatPada).getTime());
  const [target, setTarget] = useState<TargetPaksa | null>(null);

  useEffect(() => {
    const jam = setInterval(() => setDetik(Date.now()), JEDA_JAM_MS);
    return () => clearInterval(jam);
  }, []);
  // Setelah muat ulang, jam server terbaru bisa lebih baru dari detik terakhir.
  const sekarang = Math.max(detik, new Date(dimuatPada).getTime());

  useEffect(() => {
    const segar = setInterval(() => {
      if (document.visibilityState === "visible" && !target) mulai(() => router.refresh());
    }, JEDA_SEGARKAN_MS);
    return () => clearInterval(segar);
  }, [router, target]);

  const jumlahMotoris = sesi.filter((s) => s.role === "motoris").length;
  const jumlahAdminLain = sesi.filter((s) => s.role === "admin" && !s.sesi_saya).length;

  const tombolPaksa = (s: BarisSesi, kelas: string) =>
    s.sesi_saya ? (
      <span className="text-xs text-muted-foreground">Pakai tombol Keluar</span>
    ) : (
      <Button
        type="button"
        variant="outline"
        className={`${kelas} text-destructive`}
        onClick={() => setTarget({ mode: "satu", sesi: s })}
      >
        <LogOut /> Paksa logout
      </Button>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{sesi.length}</span> sesi aktif ·{" "}
          {jumlahMotoris} motoris · diperbarui {jamWib(dimuatPada, sekarang)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => mulai(() => router.refresh())} disabled={memuat}>
            {memuat ? <Loader2 className="animate-spin" /> : <RefreshCw />} Muat ulang
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="h-11 md:h-9"
            onClick={() => setTarget({ mode: "semua", jumlahMotoris, jumlahAdminLain })}
          >
            <Users /> Paksa logout semua motoris
          </Button>
        </div>
      </div>

      {sesi.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Tidak ada sesi aktif.
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Peran</TableHead>
                  <TableHead>Login</TableHead>
                  <TableHead>Terakhir aktif</TableHead>
                  <TableHead>Berakhir</TableHead>
                  <TableHead>Perangkat</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead className="w-36 text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sesi.map((s) => (
                  <TableRow key={s.user_id}>
                    <TableCell>
                      <p className="font-medium">{s.nama}</p>
                      {s.id_karyawan && <p className="font-mono text-xs text-muted-foreground">{s.id_karyawan}</p>}
                    </TableCell>
                    <TableCell>
                      <BadgePeran s={s} />
                    </TableCell>
                    <TableCell className="tabular-nums">{jamWib(s.dibuat_pada, sekarang)}</TableCell>
                    <TableCell title={jamWib(s.terakhir_aktif, sekarang)}>{waktuRelatif(s.terakhir_aktif, sekarang)}</TableCell>
                    <TableCell className="tabular-nums" title={waktuRelatif(s.kedaluwarsa_pada, sekarang)}>
                      {jamWib(s.kedaluwarsa_pada, sekarang)}
                    </TableCell>
                    <TableCell className="max-w-48 truncate" title={s.user_agent ?? undefined}>
                      {ringkasPerangkat(s.user_agent)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.ip ?? "—"}</TableCell>
                    <TableCell className="text-right">{tombolPaksa(s, "h-9")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="space-y-2 md:hidden">
            {sesi.map((s) => (
              <li key={s.user_id} className="space-y-2 rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{s.nama}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[s.id_karyawan, ringkasPerangkat(s.user_agent), s.ip].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <BadgePeran s={s} />
                </div>
                <dl className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Login</dt>
                    <dd className="tabular-nums">{jamWib(s.dibuat_pada, sekarang)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Terakhir aktif</dt>
                    <dd>{waktuRelatif(s.terakhir_aktif, sekarang)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Berakhir</dt>
                    <dd className="tabular-nums">{jamWib(s.kedaluwarsa_pada, sekarang)}</dd>
                  </div>
                </dl>
                {s.sesi_saya ? tombolPaksa(s, "") : tombolPaksa(s, "h-11 w-full")}
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="text-xs text-muted-foreground">
        Paksa logout mengakhiri sesi di semua perangkat pengguna itu (termasuk token login tersimpan) dan tercatat di Audit log.
      </p>

      <DialogPaksaLogout target={target} onTutup={() => setTarget(null)} />
    </div>
  );
}
