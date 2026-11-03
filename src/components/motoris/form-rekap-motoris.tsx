"use client";

import { useRouter } from "next/navigation";
import { simpanRekapHarian } from "@/app/motoris/rekap/actions";
import { FormRekap } from "@/components/rekap/form-rekap";
import type { DataRekap, ProdukRekap } from "@/lib/validasi/rekap";

type Props = {
  produk: ProdukRekap[];
  nplus: { id: string; nama: string; tersedia: number } | null;
  awal: DataRekap | null;
  kunciDraft: string;
  terkunci: boolean;
};

export function FormRekapMotoris({ produk, nplus, awal, kunciDraft, terkunci }: Props) {
  const router = useRouter();
  return (
    <FormRekap
      produk={produk}
      nplus={nplus}
      awal={awal}
      kunciDraft={kunciDraft}
      labelKirim={awal ? "Kirim perubahan" : "Kirim rekap"}
      terkunci={terkunci}
      dialogHasil
      kirim={(data) => simpanRekapHarian(data)}
      onBerhasil={() => router.refresh()}
    />
  );
}
