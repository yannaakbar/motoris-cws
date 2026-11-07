// Lokasi HP (tanpa Leaflet, aman diimpor komponen mana pun).
export function ambilLokasiHp(): Promise<{ lat: number; lng: number; akurasi: number }> {
  return new Promise((selesai, gagal) => {
    if (!("geolocation" in navigator)) {
      gagal(new Error("Browser tidak mendukung lokasi."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => selesai({ lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy }),
      (e) =>
        gagal(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Izin lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan browser."
              : e.code === e.TIMEOUT
                ? "Lokasi tidak didapat (waktu habis). Coba di tempat terbuka."
                : "Lokasi tidak tersedia. Pastikan GPS HP menyala.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    );
  });
}
