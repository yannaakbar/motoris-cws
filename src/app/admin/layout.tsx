import { HeaderAplikasi } from "@/components/header-aplikasi";
import { PeringatanSesi } from "@/components/peringatan-sesi";
import { sisaSesiMs, wajibPeran } from "@/lib/auth/sesi";

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const sesi = await wajibPeran("admin");
  const sisaMs = sisaSesiMs(sesi);

  return (
    <div className="min-h-dvh bg-muted/30">
      <PeringatanSesi key={sesi.kedaluwarsa_pada} sisaMs={sisaMs} />
      <HeaderAplikasi nama={sesi.nama} peran="admin" />
      <main className="mx-auto max-w-6xl p-4 md:p-6">{children}</main>
    </div>
  );
}
