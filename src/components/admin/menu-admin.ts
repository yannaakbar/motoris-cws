import {
  CalendarRange,
  Cigarette,
  ClipboardList,
  Coffee,
  FileChartColumn,
  HandCoins,
  LayoutDashboard,
  MapPinCheck,
  PackageOpen,
  ReceiptText,
  Settings,
  ShieldCheck,
  Store,
  Target,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

export type ItemMenu = { judul: string; url: string; ikon: LucideIcon };
export type GrupMenu = { judul: string; item: ItemMenu[] };

// Satu sumber untuk sidebar dan breadcrumb admin.
export const MENU_ADMIN: GrupMenu[] = [
  {
    judul: "Utama",
    item: [{ judul: "Dashboard", url: "/admin", ikon: LayoutDashboard }],
  },
  {
    judul: "Data Master",
    item: [
      { judul: "Karyawan", url: "/admin/karyawan", ikon: Users },
      { judul: "Produk Rokok", url: "/admin/produk-rokok", ikon: Cigarette },
      { judul: "Produk Gonusa", url: "/admin/produk-gonusa", ikon: Coffee },
      { judul: "Outlet", url: "/admin/outlet", ikon: Store },
    ],
  },
  {
    judul: "Operasional",
    item: [
      { judul: "Bon Stok", url: "/admin/bon-stok", ikon: PackageOpen },
      { judul: "Rekap Harian", url: "/admin/rekap-harian", ikon: ClipboardList },
      { judul: "Cek Outlet", url: "/admin/cek-outlet", ikon: MapPinCheck },
    ],
  },
  {
    judul: "KPI",
    item: [
      { judul: "Periode KPI", url: "/admin/periode-kpi", ikon: CalendarRange },
      { judul: "Target KPI", url: "/admin/target-kpi", ikon: Target },
      { judul: "Realisasi KPI", url: "/admin/realisasi-kpi", ikon: TrendingUp },
    ],
  },
  {
    judul: "Keuangan",
    item: [
      { judul: "Insentif", url: "/admin/insentif", ikon: HandCoins },
      { judul: "Slip Gaji", url: "/admin/slip-gaji", ikon: ReceiptText },
    ],
  },
  {
    judul: "Lainnya",
    item: [
      { judul: "Laporan", url: "/admin/laporan", ikon: FileChartColumn },
      { judul: "Setting", url: "/admin/setting", ikon: Settings },
      { judul: "Sesi & Audit", url: "/admin/sesi-audit", ikon: ShieldCheck },
    ],
  },
];

// Dashboard hanya aktif pada /admin persis; menu lain juga aktif di sub-halamannya.
export function menuAktif(pathname: string, url: string): boolean {
  if (url === "/admin") return pathname === url;
  return pathname === url || pathname.startsWith(`${url}/`);
}

export function cariMenu(pathname: string): { grup: GrupMenu; item: ItemMenu } | null {
  for (const grup of MENU_ADMIN) {
    const item = grup.item.find((i) => menuAktif(pathname, i.url));
    if (item) return { grup, item };
  }
  return null;
}
