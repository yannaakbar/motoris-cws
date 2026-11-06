"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cekLanggananPush, matikanNotifikasi, simpanLanggananPush } from "@/app/motoris/akun/actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { PESAN_GAGAL_TERHUBUNG } from "@/lib/auth/konstanta";

// Kartu Notifikasi di /motoris/akun (Langkah 15b, keputusan No. 31).
// Izin browser hanya diminta saat motoris menyalakan sakelar, tidak otomatis.

type Status =
  | "memeriksa"
  | "aktif"
  | "mati"
  | "ditolak"
  | "tidak_didukung"
  | "pasang_iphone"
  | "belum_dikonfigurasi"
  | "hanya_produksi";

const TEKS_STATUS: Record<Exclude<Status, "memeriksa">, { label: string; kelas: string; info?: string }> = {
  aktif: { label: "Aktif", kelas: "bg-success text-success-foreground" },
  mati: { label: "Mati", kelas: "bg-muted text-muted-foreground" },
  ditolak: {
    label: "Ditolak browser",
    kelas: "bg-destructive text-white",
    info: "Izin notifikasi ditolak. Buka pengaturan situs di browser (ikon di kiri alamat → Izin → Notifikasi → Izinkan), lalu muat ulang halaman ini.",
  },
  tidak_didukung: {
    label: "Tidak didukung",
    kelas: "bg-muted text-muted-foreground",
    info: "Browser ini tidak mendukung notifikasi. Pakai Chrome di Android.",
  },
  pasang_iphone: {
    label: "Pasang dulu",
    kelas: "bg-warning text-warning-foreground",
    info: "Di iPhone, notifikasi hanya bisa dinyalakan dari aplikasi yang sudah dipasang: buka di Safari → tombol Bagikan → Tambahkan ke Layar Utama, lalu buka dari ikon di layar utama.",
  },
  belum_dikonfigurasi: {
    label: "Belum tersedia",
    kelas: "bg-muted text-muted-foreground",
    info: "Notifikasi belum disiapkan admin.",
  },
  hanya_produksi: {
    label: "Belum tersedia",
    kelas: "bg-muted text-muted-foreground",
    info: "Notifikasi hanya bisa dicoba di versi produksi (npm run build lalu npm start, atau di Vercel).",
  },
};

function kunciKeBytes(kunci: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (kunci.length % 4)) % 4);
  const mentah = atob((kunci + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(mentah, (c) => c.charCodeAt(0));
}

function kunciSama(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  return x.every((v, i) => v === b[i]);
}

function perangkatIos(): boolean {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function terpasang(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

async function registrasiSw(): Promise<ServiceWorkerRegistration | null> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? null;
}

async function periksaStatus(vapidPublik: string | null, notifikasiAktif: boolean): Promise<Status> {
  if (!vapidPublik) return "belum_dikonfigurasi";
  const didukung = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!didukung) return perangkatIos() && !terpasang() ? "pasang_iphone" : "tidak_didukung";
  if (process.env.NODE_ENV !== "production") return "hanya_produksi";
  if (Notification.permission === "denied") return "ditolak";
  const reg = await registrasiSw();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub || !notifikasiAktif || Notification.permission !== "granted") return "mati";
  return (await cekLanggananPush(sub.endpoint)) ? "aktif" : "mati";
}

export function KartuNotifikasi({ vapidPublik, notifikasiAktif }: { vapidPublik: string | null; notifikasiAktif: boolean }) {
  const [status, setStatus] = useState<Status>("memeriksa");
  const [sedangProses, mulai] = useTransition();

  useEffect(() => {
    let batal = false;
    periksaStatus(vapidPublik, notifikasiAktif)
      .catch(() => "mati" as const)
      .then((s) => {
        if (!batal) setStatus(s);
      });
    return () => {
      batal = true;
    };
  }, [vapidPublik, notifikasiAktif]);

  function nyalakan() {
    if (!vapidPublik) return;
    mulai(async () => {
      try {
        const izin = await Notification.requestPermission();
        if (izin !== "granted") {
          setStatus(izin === "denied" ? "ditolak" : "mati");
          if (izin !== "denied") toast.info("Izin notifikasi belum diberikan.");
          return;
        }
        const reg = (await registrasiSw()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
        await navigator.serviceWorker.ready;
        const kunci = kunciKeBytes(vapidPublik);
        let sub = await reg.pushManager.getSubscription();
        // Kunci VAPID server berganti → langganan lama tidak bisa dipakai.
        if (sub && !kunciSama(sub.options.applicationServerKey, kunci)) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kunci });
        const json = sub.toJSON();
        const hasil = await simpanLanggananPush({
          endpoint: json.endpoint ?? sub.endpoint,
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
        });
        if (!hasil.ok) {
          toast.error(hasil.pesan);
          return;
        }
        setStatus("aktif");
        toast.success(hasil.pesan);
      } catch {
        toast.error("Notifikasi gagal dinyalakan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  function matikan() {
    mulai(async () => {
      try {
        const reg = await registrasiSw();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        const hasil = await matikanNotifikasi(sub?.endpoint ?? null);
        if (!hasil.ok) {
          toast.error(hasil.pesan);
          return;
        }
        await sub?.unsubscribe().catch(() => false);
        setStatus("mati");
        toast.success(hasil.pesan);
      } catch {
        toast.error(PESAN_GAGAL_TERHUBUNG);
      }
    });
  }

  const info = status === "memeriksa" ? null : TEKS_STATUS[status];
  const bisaDiubah = status === "aktif" || status === "mati";

  return (
    <Card id="notifikasi" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {status === "aktif" ? <Bell className="size-4" /> : <BellOff className="size-4" />}
          Notifikasi
        </CardTitle>
        <CardDescription>
          Pemberitahuan bon stok siap (08.30), informasi KPI (09.30), dan pengingat rekap (14.00), Senin–Jumat.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm font-medium">Notifikasi di perangkat ini</span>
          <span className="flex items-center gap-2">
            {status === "memeriksa" || sedangProses ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Memproses" />
            ) : (
              info && <Badge className={info.kelas}>{info.label}</Badge>
            )}
            <Switch
              checked={status === "aktif"}
              disabled={!bisaDiubah || sedangProses}
              onCheckedChange={(nyala) => (nyala ? nyalakan() : matikan())}
              aria-label="Notifikasi di perangkat ini"
            />
          </span>
        </label>
        {info?.info && <p className="text-sm text-muted-foreground">{info.info}</p>}
        {status !== "pasang_iphone" && (
          <p className="text-xs text-muted-foreground">
            iPhone: pasang aplikasi ke layar utama dulu (Safari → Bagikan → Tambahkan ke Layar Utama), lalu nyalakan dari
            aplikasi yang terpasang.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
