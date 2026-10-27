"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoCws } from "@/components/logo-cws";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { MENU_ADMIN, menuAktif } from "./menu-admin";

// Item aktif: latar kuning, teks hitam (juga saat di-hover).
const KELAS_AKTIF =
  "data-active:bg-sidebar-primary data-active:text-sidebar-primary-foreground data-active:font-semibold data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground";

export function SidebarAdmin() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip="Motoris CWS">
              <Link href="/admin" onClick={() => setOpenMobile(false)}>
                <LogoCws keterangan="CWS Kuningan · Admin" />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {MENU_ADMIN.map((grup) => (
          <SidebarGroup key={grup.judul}>
            <SidebarGroupLabel className="text-sidebar-foreground/60">{grup.judul}</SidebarGroupLabel>
            <SidebarMenu>
              {grup.item.map((item) => {
                const aktif = menuAktif(pathname, item.url);
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={aktif}
                      tooltip={item.judul}
                      className={`h-10 md:h-8 ${KELAS_AKTIF}`}
                    >
                      <Link
                        href={item.url}
                        aria-current={aktif ? "page" : undefined}
                        onClick={() => setOpenMobile(false)}
                      >
                        <item.ikon />
                        <span>{item.judul}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
