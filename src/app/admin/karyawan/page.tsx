import type { Metadata } from "next";
import { RiwayatNotifikasi, type BarisNotifikasiTerkirim } from "@/components/admin/karyawan/riwayat-notifikasi";
import { TabelKaryawan } from "@/components/admin/karyawan/tabel-karyawan";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { KOLOM_KARYAWAN, saranIdBerikutnya, type BarisKaryawan } from "@/lib/validasi/karyawan";

export const metadata: Metadata = { title: "Karyawan" };

export default async function HalamanKaryawan() {
  await wajibPeran("admin");
  const supabase = await createClient();

  const [daftar, semuaId, langganan, terkirim] = await Promise.all([
    supabase
      .from("profiles")
      .select(KOLOM_KARYAWAN)
      .eq("role", "motoris")
      .order("id_karyawan")
      .returns<BarisKaryawan[]>(),
    // Saran ID dari semua profil (termasuk admin yang punya ID) agar tidak bentrok.
    supabase.from("profiles").select("id_karyawan").not("id_karyawan", "is", null),
    // Notifikasi (Langkah 15b): jumlah perangkat per motoris & 50 terkirim terakhir (RLS: admin).
    supabase.from("push_langganan").select("karyawan_id"),
    supabase
      .from("notifikasi_terkirim")
      .select("id, jenis, tanggal, terkirim_pada, profiles(nama)")
      .order("terkirim_pada", { ascending: false })
      .limit(50)
      .returns<(Omit<BarisNotifikasiTerkirim, "nama"> & { profiles: { nama: string } | null })[]>(),
  ]);

  const perangkat: Record<string, number> = {};
  for (const l of langganan.data ?? []) perangkat[l.karyawan_id] = (perangkat[l.karyawan_id] ?? 0) + 1;
  const riwayat: BarisNotifikasiTerkirim[] = (terkirim.data ?? []).map(({ profiles, ...n }) => ({
    ...n,
    nama: profiles?.nama ?? "—",
  }));

  const saranId = saranIdBerikutnya((semuaId.data ?? []).map((p) => p.id_karyawan as string));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Karyawan</h1>
        <p className="text-sm text-muted-foreground">
          Data karyawan motoris dan akun login. Akun admin dikelola terpisah.
        </p>
      </div>
      {daftar.error ? (
        <Alert variant="destructive">
          <AlertDescription>Data karyawan gagal dimuat. Muat ulang halaman.</AlertDescription>
        </Alert>
      ) : (
        <TabelKaryawan data={daftar.data ?? []} saranId={saranId} perangkat={perangkat} />
      )}
      <RiwayatNotifikasi data={riwayat} galat={!!terkirim.error} />
    </div>
  );
}
