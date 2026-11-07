"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Leaflet hanya dimuat di browser (butuh window); tidak ikut render server.
export const PetaOutletDinamis = dynamic(() => import("./peta-outlet").then((m) => m.PetaOutlet), {
  ssr: false,
  loading: () => <Skeleton className="h-[70dvh] min-h-96 w-full rounded-lg" />,
});

export const PilihTitikDinamis = dynamic(() => import("./pilih-titik").then((m) => m.PilihTitik), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full rounded-lg md:h-80" />,
});
