import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { keluar } from "@/lib/auth/actions";
import { BERANDA, PATH_GANTI_PASSWORD, type Peran } from "@/lib/auth/konstanta";

const LABEL_PERAN: Record<Peran, string> = {
  admin: "Admin",
  motoris: "Motoris",
};

export function HeaderAplikasi({ nama, peran }: { nama: string; peran: Peran }) {
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4">
        <Link href={BERANDA[peran]} className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">Motoris CWS</p>
          <p className="truncate text-xs text-muted-foreground leading-tight">
            {nama} · {LABEL_PERAN[peran]}
          </p>
        </Link>

        <div className="flex shrink-0 items-center gap-1">
          <Link
            href={PATH_GANTI_PASSWORD}
            aria-label="Ganti password"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
          >
            <KeyRound className="size-4" />
            <span className="hidden sm:inline">Ganti password</span>
          </Link>
          <form action={keluar}>
            <Button type="submit" variant="outline" size="sm" aria-label="Keluar">
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Keluar</span>
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}
