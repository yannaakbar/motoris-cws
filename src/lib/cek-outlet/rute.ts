// Susun rute kunjungan cek outlet (PRD 4.15): nearest neighbour dari posisi HP lalu perbaikan 2-opt,
// jarak garis lurus (haversine). Tanpa API berbayar; hasilnya PERKIRAAN, bukan jarak jalan.
// Jalur terbuka: titik awal (posisi HP) tetap, titik akhir bebas.

export type Titik = { lat: number; lng: number };

const R_BUMI_M = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineM(a: Titik, b: Titik): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_BUMI_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Panjang jalur awal → titik[urutan[0]] → titik[urutan[1]] → … (meter). */
export function totalJarak(awal: Titik, titik: Titik[], urutan: number[]): number {
  let total = 0;
  let sebelum = awal;
  for (const i of urutan) {
    total += haversineM(sebelum, titik[i]);
    sebelum = titik[i];
  }
  return total;
}

function tetanggaTerdekat(awal: Titik, titik: Titik[]): number[] {
  const sisa = new Set(titik.map((_, i) => i));
  const hasil: number[] = [];
  let posisi = awal;
  while (sisa.size > 0) {
    let terbaik = -1;
    let jarakTerbaik = Infinity;
    for (const i of sisa) {
      const d = haversineM(posisi, titik[i]);
      if (d < jarakTerbaik) {
        jarakTerbaik = d;
        terbaik = i;
      }
    }
    hasil.push(terbaik);
    sisa.delete(terbaik);
    posisi = titik[terbaik];
  }
  return hasil;
}

/**
 * 2-opt jalur terbuka: membalik segmen urutan[i..j] bila memperpendek jalur.
 * Simpul 0 = posisi awal (tetap), simpul k+1 = titik[urutan[k]]. Ujung akhir bebas (tanpa sisi pulang).
 */
function duaOpt(awal: Titik, titik: Titik[], urutan: number[]): number[] {
  const n = urutan.length;
  if (n < 3) return urutan;
  const jalur = [...urutan];
  const simpul = (k: number) => (k === 0 ? awal : titik[jalur[k - 1]]);
  let membaik = true;
  let putaran = 0;
  while (membaik && putaran < 50) {
    membaik = false;
    putaran++;
    // Sisi (a,b) = simpul i-1→i, sisi (c,d) = simpul j→j+1 (d tidak ada bila j = n).
    for (let i = 1; i < n; i++) {
      for (let j = i + 1; j <= n; j++) {
        const a = simpul(i - 1);
        const b = simpul(i);
        const c = simpul(j);
        const sebelum = haversineM(a, b) + (j < n ? haversineM(c, simpul(j + 1)) : 0);
        const sesudah = haversineM(a, c) + (j < n ? haversineM(b, simpul(j + 1)) : 0);
        if (sesudah + 1e-6 < sebelum) {
          // balik simpul i..j = jalur[i-1..j-1]
          let kiri = i - 1;
          let kanan = j - 1;
          while (kiri < kanan) {
            [jalur[kiri], jalur[kanan]] = [jalur[kanan], jalur[kiri]];
            kiri++;
            kanan--;
          }
          membaik = true;
        }
      }
    }
  }
  return jalur;
}

/** Urutan indeks `titik` dari posisi awal: nearest neighbour lalu 2-opt. */
export function susunRute(awal: Titik, titik: Titik[]): { urutan: number[]; jarakM: number } {
  if (titik.length === 0) return { urutan: [], jarakM: 0 };
  const urutan = duaOpt(awal, titik, tetanggaTerdekat(awal, titik));
  return { urutan, jarakM: totalJarak(awal, titik, urutan) };
}
