"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MenuPengguna } from "@/components/menu-pengguna";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cariMenu } from "./menu-admin";

function BreadcrumbAdmin() {
  const pathname = usePathname();
  const hasil = cariMenu(pathname);

  if (!hasil || hasil.item.url === "/admin") {
    return (
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbPage>Dashboard</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    );
  }

  const halamanMenu = pathname === hasil.item.url;

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        <BreadcrumbItem className="hidden sm:inline-flex">{hasil.grup.judul}</BreadcrumbItem>
        <BreadcrumbSeparator className="hidden sm:block" />
        <BreadcrumbItem className="min-w-0">
          {halamanMenu ? (
            <BreadcrumbPage className="truncate">{hasil.item.judul}</BreadcrumbPage>
          ) : (
            <BreadcrumbLink asChild>
              <Link href={hasil.item.url}>{hasil.item.judul}</Link>
            </BreadcrumbLink>
          )}
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function HeaderAdmin({ nama }: { nama: string }) {
  return (
    <header className="flex h-14 items-center gap-2 border-b bg-background px-3 md:px-4">
      <SidebarTrigger className="size-10 md:size-8" />
      <Separator orientation="vertical" className="mr-1 h-5!" />
      <div className="min-w-0 flex-1">
        <BreadcrumbAdmin />
      </div>
      <MenuPengguna nama={nama} peran="admin" />
    </header>
  );
}
