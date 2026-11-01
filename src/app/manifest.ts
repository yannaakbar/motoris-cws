import type { MetadataRoute } from "next";

// Disajikan di /manifest.webmanifest (dikecualikan dari proxy sesi).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/motoris",
    name: "Motoris CWS",
    short_name: "Motoris CWS",
    description: "Aplikasi Motoris CWS Kuningan — PT Cipta Wahana Sentosa",
    lang: "id",
    start_url: "/motoris",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#09090b",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/ikon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/ikon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/ikon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/ikon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
