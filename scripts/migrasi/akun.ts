// Akun Supabase Auth lewat Admin API (service role, hanya di skrip lokal ini; tidak pernah di client).
// Password sementara hanya ditulis ke file lokal data-migrasi/, tidak pernah ke console/log.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { tulisCsv } from "./csv.ts";

export type RencanaAkun = {
  id_karyawan: string;
  nama: string;
  email: string;
  /** true = akun di-banned (karyawan nonaktif / email pengganti), tidak masuk daftar password. */
  diblokir: boolean;
};

export type HasilAkun = { id_karyawan: string; user_id: string; baru: boolean; password: string | null };

function klienAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const kunci = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !kunci) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum ada di .env.local");
  return createClient(url, kunci, { auth: { persistSession: false, autoRefreshToken: false } });
}

const HURUF = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export function passwordAcak(panjang = 12): string {
  const b = crypto.randomBytes(panjang);
  return Array.from(b, (x) => HURUF[x % HURUF.length]).join("");
}

/**
 * Buat akun yang belum ada (idempotent berdasarkan email). userIdAda = akun yang sudah ada di auth.users.
 * Akun baru motoris aktif mendapat password sementara; akun diblokir di-banned tanpa password.
 */
export async function buatAkun(rencana: RencanaAkun[], userIdAda: Map<string, string>): Promise<HasilAkun[]> {
  const admin = klienAdmin();
  const hasil: HasilAkun[] = [];
  try {
    for (const r of rencana) {
      const ada = userIdAda.get(r.email);
      if (ada) {
        hasil.push({ id_karyawan: r.id_karyawan, user_id: ada, baru: false, password: null });
        continue;
      }
      const password = r.diblokir ? passwordAcak(24) : passwordAcak();
      const { data, error } = await admin.auth.admin.createUser({
        email: r.email,
        password,
        email_confirm: true,
        app_metadata: { role: "motoris", nama: r.nama, id_karyawan: r.id_karyawan },
        ...(r.diblokir ? { ban_duration: "876000h" } : {}),
      });
      if (error || !data.user) throw new Error(`Gagal membuat akun ${r.id_karyawan}: ${error?.message ?? "tanpa data"}`);
      hasil.push({ id_karyawan: r.id_karyawan, user_id: data.user.id, baru: true, password: r.diblokir ? null : password });
    }
  } catch (e) {
    await hapusAkun(hasil.filter((h) => h.baru).map((h) => h.user_id));
    throw e;
  }
  return hasil;
}

/** Hapus akun yang dibuat run ini (dipakai saat transaksi DB gagal). */
export async function hapusAkun(userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const admin = klienAdmin();
  const gagal: string[] = [];
  for (const id of userIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) gagal.push(id);
  }
  return gagal;
}

/** Simpan password sementara; file lama tidak ditimpa. Mengembalikan path file (atau null bila tidak ada password baru). */
export function simpanPassword(dir: string, hasil: HasilAkun[], rencana: RencanaAkun[]): string | null {
  const baru = hasil.filter((h) => h.password);
  if (baru.length === 0) return null;
  let file = path.join(dir, "password_sementara.csv");
  if (fs.existsSync(file)) file = path.join(dir, `password_sementara_${Date.now()}.csv`);
  const nama = new Map(rencana.map((r) => [r.id_karyawan, r]));
  tulisCsv(file, ["id_karyawan", "nama", "email", "password_sementara"],
    baru.map((h) => [h.id_karyawan, nama.get(h.id_karyawan)?.nama ?? "", nama.get(h.id_karyawan)?.email ?? "", h.password]));
  return file;
}
