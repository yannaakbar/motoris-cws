import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, Bell, CalendarClock, ChevronRight, ClipboardCheck, Gift, TriangleAlert } from "lucide-react";
import { BadgeAchievementKpi } from "@/components/dashboard/badge-achievement";
import { KartuRingkas } from "@/components/dashboard/kartu-ringkas";
import { SegarkanRealtime } from "@/components/dashboard/segarkan-realtime";
import { AchievementKpi } from "@/components/motoris/dashboard/achievement-kpi";
import { TabelPeriodeLalu } from "@/components/motoris/dashboard/tabel-periode-lalu";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { kelompokkanAchievement, teksInfoPeriode } from "@/lib/achievement";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatRiwayatInsentif } from "@/lib/dashboard/insentif";
import { muatAchievement, muatPeriodeAktifDanLalu } from "@/lib/dashboard/periode";
import { formatBulat, formatJam, formatPeriode, formatRupiah, formatTanggal, hariIniJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { KELAS_STATUS_KPI, LABEL_STATUS_KPI } from "@/lib/validasi/realisasi";
import { INFO_KPI } from "@/lib/validasi/target";

export const metadata: Metadata = { title: "Dashboard" };

type SlipTerakhir = { diterima: number; bulan: number; tahun: number; dibayar_pada: string | null };

async function muatData() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { aktif, lalu } = await muatPeriodeAktifDanLalu(supabase, hariIniJakarta());
  const uid = auth.user?.id ?? null;
  const [achAktif, achLalu, insentif, slip, profil, langganan] = await Promise.all([
    muatAchievement(supabase, aktif?.id),
    muatAchievement(supabase, lalu?.id),
    // RLS: motoris hanya miliknya; slip hanya yang sudah dibayar.
    muatRiwayatInsentif(supabase, 1),
    supabase
      .from("slip_gaji")
      .select("diterima, bulan, tahun, dibayar_pada")
      .eq("status", "dibayar")
      .is("dihapus_pada", null)
      .order("tahun", { ascending: false })
      .order("bulan", { ascending: false })
      .limit(1)
      .maybeSingle<SlipTerakhir>(),
    // Banner "Aktifkan notifikasi" (Langkah 15b). RLS: hanya milik sendiri.
    uid
      ? supabase.from("profiles").select("notifikasi_aktif").eq("id", uid).maybeSingle<{ notifikasi_aktif: boolean }>()
      : Promise.resolve({ data: null }),
    supabase.from("push_langganan").select("id", { count: "exact", head: true }),
  ]);
  return {
    uid,
    // Belum pernah menyalakan di perangkat mana pun dan tidak sengaja dimatikan.
    ajakNotifikasi:
      !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && (profil.data?.notifikasi_aktif ?? false) && (langganan.count ?? 1) === 0,
    aktif,
    lalu,
    achAktif: kelompokkanAchievement(achAktif)[0] ?? null,
    achLalu: kelompokkanAchievement(achLalu)[0] ?? null,
    insentif: insentif[0] ?? null,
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
  const { uid, aktif, lalu, achAktif, achLalu, insentif, slip, ajakNotifikasi } = data;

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

      {ajakNotifikasi && (
        <Link
          href="/motoris/akun#notifikasi"
          className="flex min-h-11 items-center gap-3 rounded-lg border border-accent bg-accent/30 px-3 py-2 text-sm"
        >
          <Bell className="size-4 shrink-0" />
          <span className="flex-1">
            <span className="font-medium">Aktifkan notifikasi</span>
            <span className="block text-xs text-muted-foreground">Bon siap, info KPI, dan pengingat rekap.</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      )}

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
              ? `${formatPeriode(insentif.bulan, insentif.tahun)} · ${insentif.status_bayar === "sudah" ? "dibayar" : "belum dibayar"}`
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
                {achAktif ? teksInfoPeriode(achAktif) : formatPeriode(aktif.bulan, aktif.tahun)}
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
                  Realisasi = total ÷ hari berjalan (Kopi = total). Hari berjalan = hari kerja yang sudah lewat + hari ini bila sudah rekap. Butuh per hari = sisa yang harus
                  dikejar ÷ sisa HK, dibulatkan ke atas. Angka resmi untuk insentif = total ÷ HK aktual.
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
