"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Field({
  id,
  label,
  galat,
  wajib,
  bantuan,
  className,
  children,
}: {
  id: string;
  label: string;
  galat?: string;
  wajib?: boolean;
  bantuan?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className ? `space-y-1.5 ${className}` : "space-y-1.5"}>
      <Label htmlFor={id}>
        {label}
        {wajib && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {bantuan && !galat && <p className="text-xs text-muted-foreground">{bantuan}</p>}
      {galat && (
        <p id={`${id}-galat`} className="text-xs text-destructive">
          {galat}
        </p>
      )}
    </div>
  );
}

// Baris centang dengan area sentuh lebar (seluruh label bisa diklik).
export function Centang({
  id,
  label,
  keterangan,
  dicentang,
  onUbah,
  disabled,
  className,
}: {
  id: string;
  label: string;
  keterangan?: string;
  dicentang: boolean;
  onUbah: (v: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 has-data-[state=checked]:border-foreground ${className ?? ""}`}
    >
      <Checkbox id={id} checked={dicentang} onCheckedChange={(v) => onUbah(v === true)} disabled={disabled} className="mt-0.5" />
      <span className="space-y-0.5">
        <span className="block text-sm font-medium leading-none">{label}</span>
        {keterangan && <span className="block text-xs text-muted-foreground">{keterangan}</span>}
      </span>
    </label>
  );
}

// Input Rupiah: hanya angka, ditampilkan dengan titik ribuan.
export function InputRupiah({
  id,
  nilai,
  onUbah,
  galat,
  disabled,
}: {
  id: string;
  nilai: string;
  onUbah: (v: string) => void;
  galat?: string;
  disabled?: boolean;
}) {
  const angka = nilai.replace(/\D/g, "");
  const tampil = angka ? Number(angka).toLocaleString("id-ID") : "";
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">Rp</span>
      <Input
        id={id}
        value={tampil}
        onChange={(e) => onUbah(e.target.value.replace(/\D/g, "").slice(0, 12))}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={galat ? true : undefined}
        aria-describedby={galat ? `${id}-galat` : undefined}
        className="h-10 pl-9 tabular-nums"
        disabled={disabled}
      />
    </div>
  );
}
