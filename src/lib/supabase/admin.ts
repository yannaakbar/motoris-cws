import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { envServer } from "@/lib/env-server";

// Client service role: melewati RLS. Hanya untuk operasi auth.admin.*
// dari Server Action yang LEBIH DULU memanggil wajibPeran("admin").
// Perubahan tabel tetap lewat client sesi admin agar audit log mencatat pelakunya.
export function createAdminClient() {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, envServer.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
