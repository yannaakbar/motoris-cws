import Link from "next/link";
import { TandaCws } from "@/components/logo-cws";
import { MenuPengguna } from "@/components/menu-pengguna";

export function HeaderMotoris({ nama }: { nama: string }) {
  return (
    <header className="border-b bg-background pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-2 px-4">
        <Link href="/motoris" className="flex min-w-0 items-center gap-2">
          <TandaCws />
          <span className="grid min-w-0 leading-tight">
            <span className="truncate text-sm font-semibold">{nama}</span>
            <span className="truncate text-xs text-muted-foreground">Motoris CWS</span>
          </span>
        </Link>
        <MenuPengguna nama={nama} peran="motoris" hrefAkun="/motoris/akun" />
      </div>
    </header>
  );
}
