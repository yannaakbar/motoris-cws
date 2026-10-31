"use client";

import { useSegarkanRealtime, type LanggananRealtime } from "@/hooks/use-segarkan-realtime";
import { cn } from "@/lib/utils";

type Props = {
  /** Nama channel unik per halaman (mis. dashboard-admin). */
  nama: string;
  langganan: LanggananRealtime[];
  /** Jam render server (WIB), "hh:mm". Berubah setiap router.refresh(). */
  diperbarui: string;
  className?: string;
};

export function SegarkanRealtime({ nama, langganan, diperbarui, className }: Props) {
  const status = useSegarkanRealtime(nama, langganan);
  return (
    <p
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}
      title={status === "terhubung" ? "Update otomatis aktif" : status === "terputus" ? "Update otomatis terputus — muat ulang halaman" : "Menghubungkan…"}
    >
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          status === "terhubung" ? "bg-success" : status === "terputus" ? "bg-destructive" : "bg-muted-foreground/40",
        )}
      />
      Diperbarui {diperbarui}
    </p>
  );
}
