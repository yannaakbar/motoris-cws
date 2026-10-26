import { z } from "zod";

const skemaEnv = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string({ message: "NEXT_PUBLIC_SUPABASE_URL belum diisi di .env.local" })
    .url({ message: "NEXT_PUBLIC_SUPABASE_URL harus berupa URL" }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string({ message: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY belum diisi di .env.local" })
    .min(20, { message: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY tidak valid" }),
});

// Ditulis eksplisit agar Next.js bisa menyisipkan nilainya ke bundle client.
export const env = skemaEnv.parse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});
