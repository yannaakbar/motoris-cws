"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, House, Package, Target, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const MENU_MOTORIS: { label: string; url: string; ikon: LucideIcon }[] = [
  { label: "Beranda", url: "/motoris", ikon: House },
  { label: "Rekap", url: "/motoris/rekap", ikon: ClipboardList },
  { label: "Stok", url: "/motoris/stok", ikon: Package },
  { label: "KPI", url: "/motoris/kpi", ikon: Target },
  { label: "Akun", url: "/motoris/akun", ikon: UserRound },
];

function aktif(pathname: string, url: string): boolean {
  if (url === "/motoris") return pathname === url;
  return pathname === url || pathname.startsWith(`${url}/`);
}

export function NavBawahMotoris() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {MENU_MOTORIS.map((item) => {
          const ini = aktif(pathname, item.url);
          return (
            <li key={item.url}>
              <Link
                href={item.url}
                aria-current={ini ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset",
                  ini ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {/* Penanda aktif: pil kuning dengan ikon hitam. */}
                <span
                  className={cn(
                    "flex h-8 w-14 items-center justify-center rounded-full transition-colors",
                    ini && "bg-accent text-accent-foreground",
                  )}
                >
                  <item.ikon className="size-5" strokeWidth={ini ? 2.5 : 2} />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
