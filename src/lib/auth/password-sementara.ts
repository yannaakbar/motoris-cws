import "server-only";
import { randomInt } from "node:crypto";

// Tanpa karakter yang mudah tertukar saat dibacakan/diketik di HP (0/O, 1/l/I).
const HURUF_BESAR = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const HURUF_KECIL = "abcdefghijkmnpqrstuvwxyz";
const ANGKA = "23456789";
const SEMUA = HURUF_BESAR + HURUF_KECIL + ANGKA;

/**
 * Password sementara acak (CSPRNG), minimal satu huruf besar, huruf kecil, dan angka.
 * Hanya ditampilkan sekali ke admin; JANGAN disimpan atau ditulis ke log.
 */
export function buatPasswordSementara(panjang = 12): string {
  const karakter = [
    HURUF_BESAR[randomInt(HURUF_BESAR.length)],
    HURUF_KECIL[randomInt(HURUF_KECIL.length)],
    ANGKA[randomInt(ANGKA.length)],
  ];
  while (karakter.length < panjang) karakter.push(SEMUA[randomInt(SEMUA.length)]);
  // Fisher–Yates agar posisi karakter wajib tidak tetap.
  for (let i = karakter.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [karakter[i], karakter[j]] = [karakter[j], karakter[i]];
  }
  return karakter.join("");
}
