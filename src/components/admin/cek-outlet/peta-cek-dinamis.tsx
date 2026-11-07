"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Leaflet hanya dimuat di browser (butuh window).
export const PetaCekDinamis = dynamic(() => import("./peta-cek").then((m) => m.PetaCek), {
  ssr: false,
  loading: () => <Skeleton className="h-[60dvh] min-h-80 w-full rounded-lg" />,
});
