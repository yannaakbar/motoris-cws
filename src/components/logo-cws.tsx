import { cn } from "@/lib/utils";

// Tanda merek: kotak kuning dengan teks hitam (kuning selalu sebagai latar).
export function TandaCws({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-[0.7rem] font-black tracking-tight text-accent-foreground",
        className,
      )}
    >
      CWS
    </span>
  );
}

export function LogoCws({ className, keterangan }: { className?: string; keterangan?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <TandaCws />
      <span className="grid min-w-0 leading-tight">
        <span className="truncate text-sm font-semibold">Motoris CWS</span>
        {keterangan && <span className="truncate text-xs opacity-70">{keterangan}</span>}
      </span>
    </span>
  );
}
