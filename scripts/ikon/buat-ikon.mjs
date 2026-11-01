// Membuat ikon PWA dari scripts/ikon/ikon.svg. Jalankan sekali bila desain ikon berubah:
//   node scripts/ikon/buat-ikon.mjs
// Memakai sharp (sudah terpasang sebagai dependensi Next.js).
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile(new URL("./ikon.svg", import.meta.url));
for (const [ukuran, nama] of [
  [192, "public/icons/ikon-192.png"],
  [512, "public/icons/ikon-512.png"],
  [180, "public/icons/apple-touch-icon.png"],
]) {
  await sharp(svg, { density: 300 }).resize(ukuran, ukuran).png().toFile(nama);
  console.log("ditulis", nama);
}
