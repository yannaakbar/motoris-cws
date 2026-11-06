import { z } from "zod";

// Langganan Web Push dari PushSubscription.toJSON() (batas sama dengan constraint 0028).
export const skemaEndpoint = z
  .string({ message: "Langganan notifikasi tidak valid" })
  .max(2000, { message: "Langganan notifikasi tidak valid" })
  .regex(/^https:\/\//, { message: "Langganan notifikasi tidak valid" });

export const skemaLangganan = z.object({
  endpoint: skemaEndpoint,
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(100),
});

export type InputLangganan = z.infer<typeof skemaLangganan>;
