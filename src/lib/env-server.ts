import "server-only";
import { z } from "zod";

// Variabel rahasia: hanya boleh diimpor kode server. Impor dari komponen client
// akan menggagalkan build berkat paket server-only.
const skemaEnvServer = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string({ message: "SUPABASE_SERVICE_ROLE_KEY belum diisi di .env.local" })
    .min(20, { message: "SUPABASE_SERVICE_ROLE_KEY tidak valid" }),
});

export const envServer = skemaEnvServer.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
});
