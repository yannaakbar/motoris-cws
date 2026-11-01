import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { DaftarServiceWorker } from "@/components/daftar-service-worker";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Motoris CWS", template: "%s · Motoris CWS" },
  description: "Aplikasi Motoris CWS Kuningan — PT Cipta Wahana Sentosa",
  robots: { index: false, follow: false },
  applicationName: "Motoris CWS",
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Motoris CWS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Agar env(safe-area-inset-*) berlaku di HP berponi/berlekuk.
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className={`${geist.variable} ${geist.className} antialiased`}>
        <TooltipProvider>{children}</TooltipProvider>
        <DaftarServiceWorker />
      </body>
    </html>
  );
}
