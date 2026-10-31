import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, CalendarClock, ClipboardCheck, Gift, TriangleAlert } from "lucide-react";
import { BadgeAchievementKpi } from "@/components/dashboard/badge-achievement";
import { KartuRingkas } from "@/components/dashboard/kartu-ringkas";
import { SegarkanRealtime } from "@/components/dashboard/segarkan-realtime";
import { AchievementKpi } from "@/components/motoris/dashboard/achievement-kpi";
import { TabelPeriodeLalu } from "@/components/motoris/dashboard/tabel-periode-lalu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { kelompokkanAchievement } from "@/lib/achievement";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatAchievement, muatPeriodeAktifDanLalu } from "@/lib/dashboard/periode";
import { formatBulat, formatJam, formatPeriode, formatRupiah, formatTanggal, hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KELAS_STATUS_KPI, LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";
import { INFO_KPI } from "@/lib/validasi/target";

export const metadata: Metadata = { title: "Dashboard" };

type InsentifTerakhir = { total: number; status_bayar: "belum" | "sudah"; periode_kpi: { bulan: number; tahun: number } | null };
type SlipTerakhir = { diterima: number; bulan: number; tahun: number; dibayar_pada: string | null };

async function muatData() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { aktif, lalu } = await muatPeriodeAktifDanLalu(supabase, hariIniJakarta());
  const [achAktif, achLalu, insentif, slip] = await Promise.all([
    muatAchievement(supabase, aktif?.id),
    muatAchievement(supabase, lalu?.id),
    // RLS: motoris hanya miliknya; slip hanya yang sudah dibayar.
    supabase
      .from("insentif")
      .select("total, status_bayar, periode_kpi(bulan, tahun)")
      .is("dihapus_pada", null)
      .order("dibuat_pada", { ascending: false })
      .limit(1)
      .maybeSingle<InsentifTerakhir>(),
    supabase
      .from("slip_gaji")
      .select("diterima, bulan, tahun, dibayar_pada")
      .eq("status", "dibayar")
      .is("dihapus_pada", null)
      .order("tahun", { ascending: false })
      .order("bulan", { ascending: false })
      .limit(1)
      .maybeSingle<SlipTerakhir>(),
  ]);
  return {
    uid: auth.user?.id ?? null,
    aktif,
    lalu,
    achAktif: kelompokkanAchievement(achAktif)[0] ?? null,
    achLalu: kelompokkanAchievement(achLalu)[0] ?? null,
    insentif: insentif.data,
    slip: slip.data,
  };
}

export default async function DashboardMotoris() {
  const sesi = await wajibPeran("motoris");
  let data: Awaited<ReturnType<typeof muatData>>;
  try {
    data = await muatData();
  } catch {
    return (
      <Alert variant="destructive">
        <AlertDescription>Dashboard gagal dimuat. Muat ulang halaman.</AlertDescription>
      </Alert>
    );
  }
  const { uid, aktif, lalu, achAktif, achLalu, insentif, slip } = data;

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">Halo, {sesi.nama}</h1>
          <p className="text-sm text-muted-foreground">{aktif ? `Periode ${formatPeriode(aktif.bulan, aktif.tahun)}` : "Belum ada periode aktif"}</p>
        </div>
        {uid && (
          <SegarkanRealtime
            nama={`dashboard-motoris-${uid}`}
            langganan={[{ tabel: "realisasi_kpi", filter: `karyawan_id=eq.${uid}` }]}
            diperbarui={formatJam()}
            className="shrink-0"
          />
        )}
      </div>

      {/* Target periode aktif */}
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-sm font-medium">Target periode aktif</CardTitle>
          {aktif && (
            <CardDescription className="text-xs">
              {formatTanggal(aktif.tgl_mulai)} – {formatTanggal(aktif.tgl_selesai)}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="px-4">
          {achAktif?.ada_target ? (
            <ul className="grid grid-cols-4 gap-x-2 gap-y-2">
              {achAktif.kpi.map((b) => (
                <li key={b.kpi} className="min-w-0">
                  <div className="truncate text-[11px] text-muted-foreground">{INFO_KPI[b.kpi].label}</div>
                  <div className="text-sm font-semibold tabular-nums">{formatBulat(b.target)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{aktif ? "Target belum diisi admin." : "Belum ada data"}</p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <KartuRingkas
          judul="KPI periode lalu"
          ikon={ClipboardCheck}
          nilai={
            achLalu?.status_kpi ? <Badge className={KELAS_STATUS_KPI[achLalu.status_kpi]}>{LABEL_STATUS_KPI[achLalu.status_kpi]}</Badge> : null
          }
          keterangan={lalu ? formatPeriode(lalu.bulan, lalu.tahun) : undefined}
        />
        <KartuRingkas
          judul="Insentif terakhir"
          ikon={Gift}
          nilai={insentif ? formatRupiah(insentif.total) : null}
          keterangan={
            insentif
              ? `${insentif.periode_kpi ? formatPeriode(insentif.periode_kpi.bulan, insentif.periode_kpi.tahun) : ""} · ${insentif.status_bayar === "sudah" ? "dibayar" : "belum dibayar"}`
              : undefined
          }
        />
        <KartuRingkas
          judul="Gaji terakhir diterima"
          ikon={Banknote}
          nilai={slip ? formatRupiah(slip.diterima) : null}
          keterangan={slip ? `Slip ${formatPeriode(slip.bulan, slip.tahun)}${slip.dibayar_pada ? ` · ${formatTanggal(slip.dibayar_pada)}` : ""}` : undefined}
        />
        <KartuRingkas
          judul="Sisa HK"
          ikon={CalendarClock}
          nilai={achAktif?.ada_target ? formatBulat(achAktif.sisa_hk) : null}
          keterangan={achAktif?.ada_target ? `HK ${achAktif.hk_aktual} dari ${achAktif.hk_target}` : undefined}
        />
      </div>

      {/* Achievement periode aktif */}
      {aktif && (
        <Card className="gap-3 py-4">
          <CardHeader className="flex flex-row items-start justify-between gap-2 px-4">
            <div>
              <CardTitle className="text-base">Achievement</CardTitle>
              <CardDescription className="text-xs">
                {achAktif ? `Sisa ${achAktif.sisa_hk} HK · HK ${achAktif.hk_aktual}/${achAktif.hk_target}` : formatPeriode(aktif.bulan, aktif.tahun)}
              </CardDescription>
            </div>
            {achAktif && <BadgeAchievementKpi badge={achAktif.badge_keseluruhan} />}
          </CardHeader>
          <CardContent className="space-y-3 px-4">
            {!achAktif ? (
              <p className="text-sm text-muted-foreground">Belum ada target atau rekap untuk periode ini.</p>
            ) : (
              <>
                {!achAktif.ada_target && (
                  <Alert className="border-warning">
                    <TriangleAlert className="text-warning" />
                    <AlertTitle>Target belum diisi</AlertTitle>
                    <AlertDescription>Achievement tampil setelah admin mengisi target.</AlertDescription>
                  </Alert>
                )}
                {!achAktif.ada_rekap && <p className="text-xs text-muted-foreground">Belum ada rekap periode ini — realisasi masih 0.</p>}
                <AchievementKpi data={achAktif} />
                <p className="text-[11px] text-muted-foreground">
                  Realisasi = rata-rata per HK aktual (Kopi = total). Butuh per hari = sisa yang harus dikejar ÷ sisa HK, dibulatkan ke atas.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Periode sebelumnya */}
      <Card className="gap-2 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-base">Periode sebelumnya</CardTitle>
          <CardDescription className="text-xs">{lalu ? formatPeriode(lalu.bulan, lalu.tahun) : "Belum ada periode sebelumnya"}</CardDescription>
        </CardHeader>
        <CardContent className="px-4">
          {achLalu ? <TabelPeriodeLalu data={achLalu} /> : <p className="text-sm text-muted-foreground">Belum ada data</p>}
        </CardContent>
      </Card>

      <p className="text-center text-xs">
        <Link href="/motoris/kpi" className="underline underline-offset-2">
          Lihat detail target KPI
        </Link>
      </p>
    </div>
  );
}
