import { HeaderMotoris } from "@/components/motoris/header-motoris";
import { NavBawahMotoris } from "@/components/motoris/nav-bawah-motoris";
import { PeringatanSesi } from "@/components/peringatan-sesi";
import { sisaSesiMs, wajibPeran } from "@/lib/auth/sesi";

export default async function LayoutMotoris({ children }: { children: React.ReactNode }) {
  const sesi = await wajibPeran("motoris");
  const sisaMs = sisaSesiMs(sesi);

  return (
    <div className="min-h-dvh bg-muted/40">
      <div className="sticky top-0 z-40">
        <PeringatanSesi key={sesi.kedaluwarsa_pada} sisaMs={sisaMs} />
        <HeaderMotoris nama={sesi.nama} />
      </div>
      {/* Ruang bawah = tinggi navigasi bawah (4rem) + safe-area + jarak. */}
      <main className="mx-auto max-w-md p-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
      <NavBawahMotoris />
    </div>
  );
}
