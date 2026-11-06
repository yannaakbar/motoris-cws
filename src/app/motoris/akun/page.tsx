import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import { KartuNotifikasi } from "@/components/motoris/kartu-notifikasi";
import { SlipGajiMotoris } from "@/components/motoris/slip-gaji";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { keluar } from "@/lib/auth/actions";
import { PATH_GANTI_PASSWORD } from "@/lib/auth/konstanta";
import { wajibPeran } from "@/lib/auth/sesi";
import { createClient } from "@/lib/supabase/server";
import { inisial } from "@/lib/utils";
import { KOLOM_SLIP, type BarisSlip } from "@/lib/validasi/slip";

export const metadata: Metadata = { title: "Akun" };

type ProfilSingkat = {
  id_karyawan: string | null;
  email: string | null;
  jabatan: string | null;
  dso: string | null;
  no_hp: string | null;
  notifikasi_aktif: boolean;
};

export default async function HalamanAkun() {
  const sesi = await wajibPeran("motoris");

  // RLS profiles_select: motoris hanya bisa membaca barisnya sendiri.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data: profil }, { data: slip }] = await Promise.all([
    user
      ? supabase.from("profiles").select("id_karyawan, email, jabatan, dso, no_hp, notifikasi_aktif").eq("id", user.id).maybeSingle<ProfilSingkat>()
      : Promise.resolve({ data: null }),
    // RLS slip_gaji: motoris hanya melihat slip miliknya yang sudah dibayar.
    supabase
      .from("v_slip_gaji")
      .select(KOLOM_SLIP)
      .eq("status", "dibayar")
      .order("tahun", { ascending: false })
      .order("bulan", { ascending: false })
      .limit(24)
      .returns<BarisSlip[]>(),
  ]);

  const baris: [string, string | null | undefined][] = [
    ["ID karyawan", profil?.id_karyawan],
    ["Jabatan", profil?.jabatan],
    ["DSO", profil?.dso],
    ["Email", profil?.email ?? user?.email],
    ["No. HP", profil?.no_hp],
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Akun</h1>

      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              <AvatarFallback className="bg-primary font-semibold text-primary-foreground">
                {inisial(sesi.nama)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-semibold">{sesi.nama}</p>
              <p className="text-sm text-muted-foreground">Motoris</p>
            </div>
          </div>

          <dl className="divide-y text-sm">
            {baris.map(([label, nilai]) => (
              <div key={label} className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 truncate text-right font-medium">{nilai || "—"}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <KartuNotifikasi
        vapidPublik={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null}
        notifikasiAktif={profil?.notifikasi_aktif ?? true}
      />

      <SlipGajiMotoris slip={slip ?? []} />

      <div className="space-y-2">
        <Button asChild variant="outline" className="h-12 w-full justify-start gap-3 bg-background">
          <Link href={PATH_GANTI_PASSWORD}>
            <KeyRound className="size-5" />
            Ganti password
          </Link>
        </Button>
        <form action={keluar}>
          <Button
            type="submit"
            variant="outline"
            className="h-12 w-full justify-start gap-3 bg-background text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="size-5" />
            Keluar
          </Button>
        </form>
      </div>
    </div>
  );
}
