// Kompres foto di HP sebelum diunggah (client): lebar maks 1280 px, JPEG ±0,8.
// Menggambar ulang ke canvas membuang seluruh metadata EXIF (termasuk GPS) dari file asli.

const LEBAR_MAKS = 1280;
const KUALITAS = [0.8, 0.7, 0.6, 0.5];

function keBlob(kanvas: HTMLCanvasElement, kualitas: number): Promise<Blob | null> {
  return new Promise((selesai) => kanvas.toBlob(selesai, "image/jpeg", kualitas));
}

export async function kompresFoto(file: File, batasByte: number): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("File bukan gambar.");
  // imageOrientation 'from-image' memutar foto sesuai orientasi kamera sebelum EXIF dibuang.
  const gambar = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const skala = Math.min(1, LEBAR_MAKS / gambar.width);
    const kanvas = document.createElement("canvas");
    kanvas.width = Math.round(gambar.width * skala);
    kanvas.height = Math.round(gambar.height * skala);
    const ctx = kanvas.getContext("2d");
    if (!ctx) throw new Error("Browser tidak mendukung pengolahan gambar.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, kanvas.width, kanvas.height);
    ctx.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
    for (const q of KUALITAS) {
      const blob = await keBlob(kanvas, q);
      if (blob && blob.size <= batasByte) return blob;
    }
    throw new Error("Foto masih lebih dari 1 MB setelah dikompres.");
  } finally {
    gambar.close();
  }
}

/** PUT langsung ke R2 dengan progres (fetch tidak punya progres unggah). */
export function unggahDenganProgres(url: string, blob: Blob, onProgres: (persen: number) => void): Promise<void> {
  return new Promise((selesai, gagal) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "image/jpeg");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgres(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? selesai() : gagal(new Error(`Unggah ditolak (HTTP ${xhr.status}).`)));
    xhr.onerror = () => gagal(new Error("Unggah gagal. Periksa koneksi lalu coba lagi."));
    xhr.ontimeout = () => gagal(new Error("Unggah terlalu lama. Coba lagi."));
    xhr.timeout = 120_000;
    xhr.send(blob);
  });
}
