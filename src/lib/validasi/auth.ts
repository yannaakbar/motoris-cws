import { z } from "zod";

export const skemaLogin = z.object({
  email: z
    .string({ message: "Email wajib diisi" })
    .trim()
    .toLowerCase()
    .min(1, { message: "Email wajib diisi" })
    .max(254, { message: "Email terlalu panjang" })
    .email({ message: "Format email tidak valid" }),
  password: z
    .string({ message: "Password wajib diisi" })
    .min(1, { message: "Password wajib diisi" })
    .max(72, { message: "Password terlalu panjang" }),
});

export const skemaPasswordBaru = z
  .string({ message: "Password baru wajib diisi" })
  .min(8, { message: "Password baru minimal 8 karakter" })
  .max(72, { message: "Password baru maksimal 72 karakter" })
  .regex(/[A-Za-z]/, { message: "Password baru harus mengandung huruf" })
  .regex(/\d/, { message: "Password baru harus mengandung angka" });

export const skemaGantiPassword = z
  .object({
    password_lama: z.string().max(72).optional(),
    password_baru: skemaPasswordBaru,
    konfirmasi: z.string({ message: "Konfirmasi password wajib diisi" }),
  })
  .refine((d) => d.password_baru === d.konfirmasi, {
    message: "Konfirmasi password tidak sama",
    path: ["konfirmasi"],
  })
  .refine((d) => !d.password_lama || d.password_baru !== d.password_lama, {
    message: "Password baru tidak boleh sama dengan password lama",
    path: ["password_baru"],
  });

export type GalatField = Partial<Record<string, string>>;

// Ambil pesan pertama per field dari hasil Zod.
export function galatPerField(issues: readonly { path: readonly PropertyKey[]; message: string }[]): GalatField {
  const hasil: GalatField = {};
  for (const issue of issues) {
    const kunci = String(issue.path[0] ?? "form");
    if (!hasil[kunci]) hasil[kunci] = issue.message;
  }
  return hasil;
}
