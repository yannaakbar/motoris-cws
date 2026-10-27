import { cookies } from "next/headers";
import { HeaderAdmin } from "@/components/admin/header-admin";
import { SidebarAdmin } from "@/components/admin/sidebar-admin";
import { PeringatanSesi } from "@/components/peringatan-sesi";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { sisaSesiMs, wajibPeran } from "@/lib/auth/sesi";

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const sesi = await wajibPeran("admin");
  const sisaMs = sisaSesiMs(sesi);
  // Status ciut/buka sidebar disimpan komponen sidebar di cookie ini.
  const sidebarTerbuka = (await cookies()).get("sidebar_state")?.value !== "false";

  return (
    <SidebarProvider defaultOpen={sidebarTerbuka}>
      <SidebarAdmin />
      <SidebarInset className="min-w-0 bg-muted/40">
        <div className="sticky top-0 z-40">
          <PeringatanSesi key={sesi.kedaluwarsa_pada} sisaMs={sisaMs} />
          <HeaderAdmin nama={sesi.nama} />
        </div>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">{children}</main>
      </SidebarInset>
      <Toaster theme="light" position="top-center" richColors />

    </SidebarProvider>
  );
}
