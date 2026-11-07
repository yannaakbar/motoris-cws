import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { InfoOutlet } from "@/lib/validasi/outlet";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Saran isian zona & sektor (datalist) dari info_outlet. */
export async function muatSaranOutlet(supabase: Supabase): Promise<{ zona: string[]; sektor: string[] }> {
  const { data, error } = await supabase.rpc("info_outlet");
  if (error || !data) {
    if (error) console.error("[outlet] info_outlet gagal", { code: error.code, message: error.message });
    return { zona: [], sektor: [] };
  }
  const info = data as InfoOutlet;
  return {
    zona: info.zona,
    sektor: [...new Set(info.sektor.map((s) => s.sektor))].sort((a, b) => a.localeCompare(b, "id")),
  };
}
