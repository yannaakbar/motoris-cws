export { cn } from "cn"

// Dua huruf awal nama untuk avatar, mis. "Budi Santoso" → "BS".
export function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean)
  return (kata.length > 1 ? kata[0][0] + kata[1][0] : (kata[0] ?? "?").slice(0, 2)).toUpperCase()
}
