import { HeaderAplikasi } from "@/components/header-aplikasi";
import { PeringatanSesi } from "@/components/peringatan-sesi";
import { sisaSesiMs, wajibPeran } from "@/lib/auth/sesi";

export default async function LayoutMotoris({ children }: { children: React.ReactNode }) {
  const sesi = await wajibPeran("motoris");
  const sisaMs = sisaSesiMs(sesi);

  return (
    <div className="min-h-dvh bg-muted/30">
      <PeringatanSesi key={sesi.kedaluwarsa_pada} sisaMs={sisaMs} />
      <HeaderAplikasi nama={sesi.nama} peran="motoris" />
      <main className="mx-auto max-w-md p-4">{children}</main>
    </div>
  );
}
