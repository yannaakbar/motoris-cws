"use client";

import Link from "next/link";
import { useTransition } from "react";
import { KeyRound, LogOut, UserRound } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { keluar } from "@/lib/auth/actions";
import { PATH_GANTI_PASSWORD, type Peran } from "@/lib/auth/konstanta";
import { inisial } from "@/lib/utils";

const LABEL_PERAN: Record<Peran, string> = {
  admin: "Admin",
  motoris: "Motoris",
};

export function MenuPengguna({
  nama,
  peran,
  hrefAkun,
}: {
  nama: string;
  peran: Peran;
  hrefAkun?: string;
}) {
  const [sedangKeluar, mulaiTransisi] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring"
        aria-label="Menu akun"
      >
        <Avatar className="size-9">
          <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
            {inisial(nama)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="grid font-normal">
          <span className="truncate text-sm font-semibold text-foreground">{nama}</span>
          <span className="text-xs text-muted-foreground">{LABEL_PERAN[peran]}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {hrefAkun && (
            <DropdownMenuItem asChild className="min-h-10">
              <Link href={hrefAkun}>
                <UserRound />
                Akun saya
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild className="min-h-10">
            <Link href={PATH_GANTI_PASSWORD}>
              <KeyRound />
              Ganti password
            </Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className="min-h-10"
          disabled={sedangKeluar}
          // Action dipanggil langsung (bukan <form> di dalam menu) agar tidak hilang saat menu tertutup.
          onSelect={() => mulaiTransisi(() => keluar())}
        >
          <LogOut />
          {sedangKeluar ? "Keluar..." : "Keluar"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
