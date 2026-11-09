import type { Metadata } from "next";
import { Banknote, Gift, HandCoins, Users } from "lucide-react";
import { BelumRekap } from "@/components/admin/dashboard/belum-rekap";
import { PeringkatKpi } from "@/components/admin/dashboard/peringkat-kpi";
import { TabelAchievement } from "@/components/admin/dashboard/tabel-achievement";
import { TrenHarian, type BarisTren } from "@/components/admin/dashboard/tren-harian";
import { KartuRingkas } from "@/components/dashboard/kartu-ringkas";
import { SegarkanRealtime } from "@/components/dashboard/segarkan-realtime";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { kelompokkanAchievement } from "@/lib/achievement";
import { wajibPeran } from "@/lib/auth/sesi";
import { muatAchievement, muatPeriodeAktifDanLalu } from "@/lib/dashboard/periode";
import { formatBulat, formatJam, formatPeriode, formatRupiah, formatTanggal, hariIniJakarta, hariLibur, NAMA_BULAN } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard Admin" };

type Motoris = { id: string; nama: string; id_karyawan: string | null };

function jumlah<T>(baris: T[] | null, ambil: (b: T) => number): number {
  return (baris ?? []).reduce((n, b) => n + Number(ambil(b)), 0);
}

async function muatData() {
  const supabase = await createClient();
  const hariIni = hariIniJakarta();
  const [tahun, bulan] = hariIni.split("-").map(Number);
  const { aktif, lalu } = await muatPeriodeAktifDanLalu(supabase, hariIni);

  const [achievement, tren, motoris, rekapHariIni, insentifLalu, belumBayar, slipBulanIni] = await Promise.all([
    muatAchievement(supabase, aktif?.id),
    aktif ? supabase.rpc("tren_harian_periode", { p_periode_id: aktif.id }) : Promise.resolve({ data: [], error: null }),
    supabase.from("profiles").select("id, nama, id_karyawan").eq("role", "motoris").eq("status", "aktif").order("nama").returns<Motoris[]>(),
    supabase.from("rekap_harian").select("karyawan_id").eq("tanggal", hariIni).is("dihapus_pada", null).returns<{ karyawan_id: string }[]>(),
    lalu
      ? supabase.from("insentif").select("total").eq("periode_id", lalu.id).is("dihapus_pada", null).returns<{ total: number }[]>()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("insentif").select("total").eq("status_bayar", "belum").is("dihapus_pada", null).returns<{ total: number }[]>(),
    supabase
      .from("slip_gaji")
      .select("diterima, status")
      .eq("tahun", tahun)
      .eq("bulan", bulan)
      .is("dihapus_pada", null)
      .returns<{ diterima: number; status: "draft" | "final" | "dibayar" }[]>(),
  ]);
  for (const h of [tren, motoris, rekapHariIni, insentifLalu, belumBayar, slipBulanIni]) {
    if (h.error) throw new Error(h.error.message);
  }

  const sudahRekap = new Set((rekapHariIni.data ?? []).map((r) => r.karyawan_id));
  const daftarMotoris = motoris.data ?? [];
  // Keputusan No. 26: hanya slip final/dibayar yang dijumlah; draft cukup dihitung jumlahnya.
  const slip = slipBulanIni.data ?? [];
  return {
    hariIni,
    bulan,
    tahun,
    aktif,
    lalu,
    achievement: kelompokkanAchievement(achievement),
    tren: (tren.data ?? []) as BarisTren[],
    motorisAktif: daftarMotoris,
    belumRekap: daftarMotoris.filter((m) => !sudahRekap.has(m.id)),
    insentifLalu: insentifLalu.data,
    belumBayar: belumBayar.data ?? [],
    slipBulanIni: slip.filter((s) => s.status !== "draft"),
    slipDraft: slip.filter((s) => s.status === "draft").length,
  };
}

export default async function DashboardAdmin() {
  await wajibPeran("admin");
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
  const { hariIni, bulan, tahun, aktif, lalu, achievement, tren, motorisAktif, belumRekap, insentifLalu, belumBayar, slipBulanIni, slipDraft } = data;
  const libur = hariLibur(hariIni);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {aktif
              ? `Periode ${formatPeriode(aktif.bulan, aktif.tahun)} · ${formatTanggal(aktif.tgl_mulai)} – ${formatTanggal(aktif.tgl_selesai)} · HK target ${aktif.hk_target}`
              : "Belum ada periode KPI aktif"}
          </p>
        </div>
        <SegarkanRealtime
          nama="dashboard-admin"
          langganan={[
            { tabel: "realisasi_kpi" },
            { tabel: "rekap_harian" },
            // 0032: kartu insentif & gaji, target (achievement), motoris aktif / belum rekap.
            { tabel: "insentif" },
            { tabel: "slip_gaji" },
            { tabel: "target_kpi" },
            { tabel: "profiles" },
          ]}
          diperbarui={formatJam()}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KartuRingkas judul="Motoris aktif" ikon={Users} nilai={formatBulat(motorisAktif.length)} />
        <KartuRingkas
          judul="Insentif periode lalu"
          ikon={Gift}
          nilai={insentifLalu?.length ? formatRupiah(jumlah(insentifLalu, (b) => b.total)) : null}
          keterangan={lalu ? `${formatPeriode(lalu.bulan, lalu.tahun)}${insentifLalu?.length ? ` · ${insentifLalu.length} motoris` : ""}` : undefined}
        />
        <KartuRingkas
          judul="Insentif belum dibayar"
          ikon={HandCoins}
          nilai={formatBulat(belumBayar.length)}
          keterangan={belumBayar.length ? formatRupiah(jumlah(belumBayar, (b) => b.total)) : "Tidak ada"}
        />
        <KartuRingkas
          judul="Total gaji bulan ini"
          ikon={Banknote}
          nilai={slipBulanIni.length ? formatRupiah(jumlah(slipBulanIni, (b) => b.diterima)) : null}
          keterangan={
            <>
              {`Slip ${NAMA_BULAN[bulan - 1]} ${tahun}${slipBulanIni.length ? ` · ${slipBulanIni.length} slip final/dibayar` : ""}`}
              {slipDraft > 0 && <span className="block">+{formatBulat(slipDraft)} slip draft belum dihitung</span>}
            </>
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Achievement motoris</CardTitle>
            <CardDescription>Diurutkan dari yang paling tertinggal. Angka dihitung server dari realisasi & target.</CardDescription>
          </CardHeader>
          <CardContent>
            {aktif ? <TabelAchievement data={achievement} /> : <p className="text-sm text-muted-foreground">Belum ada periode aktif.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Belum rekap hari ini</CardTitle>
            <CardDescription>{formatTanggal(hariIni)}</CardDescription>
          </CardHeader>
          <CardContent>
            <BelumRekap libur={libur} motoris={belumRekap} totalAktif={motorisAktif.length} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Tren harian</CardTitle>
            <CardDescription>Total semua motoris per hari kerja periode aktif. Omset = QTY rokok (bks).</CardDescription>
          </CardHeader>
          <CardContent>
            {aktif ? <TrenHarian data={tren} /> : <p className="text-sm text-muted-foreground">Belum ada periode aktif.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Peringkat per KPI</CardTitle>
            <CardDescription>Urutan realisasi periode aktif.</CardDescription>
          </CardHeader>
          <CardContent>
            <PeringkatKpi data={achievement} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
