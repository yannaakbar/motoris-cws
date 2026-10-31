"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export type LanggananRealtime = { tabel: string; filter?: string };
export type StatusRealtime = "menghubungkan" | "terhubung" | "terputus";

/**
 * Berlangganan postgres_changes (RLS tetap berlaku) lalu ambil ulang data server
 * lewat router.refresh() dengan debounce. Satu channel per mount; dilepas saat unmount
 * sehingga tidak ada langganan ganda (termasuk mount ganda StrictMode).
 */
export function useSegarkanRealtime(nama: string, langganan: LanggananRealtime[], jedaMs = 1000): StatusRealtime {
  const router = useRouter();
  const [status, setStatus] = useState<StatusRealtime>("menghubungkan");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Kunci teks agar array baru dengan isi sama tidak membuat ulang channel.
  const kunci = JSON.stringify(langganan);

  useEffect(() => {
    const supabase = createClient();
    const daftar = JSON.parse(kunci) as LanggananRealtime[];
    const segarkan = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), jedaMs);
    };

    let channel = supabase.channel(nama);
    for (const l of daftar) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table: l.tabel, filter: l.filter }, segarkan);
    }
    channel.subscribe((s) => {
      if (s === "SUBSCRIBED") setStatus("terhubung");
      else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") setStatus("terputus");
    });

    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      void supabase.removeChannel(channel);
    };
  }, [nama, kunci, jedaMs, router]);

  return status;
}
