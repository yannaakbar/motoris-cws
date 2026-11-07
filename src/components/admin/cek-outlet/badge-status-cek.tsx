import { Badge } from "@/components/ui/badge";
import { cn } from "cn";
import { LABEL_STATUS_CEK, LABEL_STATUS_ITEM, type StatusCek, type StatusItem } from "@/lib/validasi/cek-outlet";

// Warna status (bukan kuning merek): abu = belum, hijau = sudah dicek, oranye = tutup, merah = tidak ditemukan.
export const KELAS_STATUS_ITEM: Record<StatusItem, string> = {
  belum: "bg-muted text-muted-foreground",
  sudah_dicek: "bg-success text-success-foreground",
  tutup: "bg-warning text-warning-foreground",
  tidak_ditemukan: "bg-destructive text-white",
};

export function BadgeStatusItem({ status, className }: { status: StatusItem; className?: string }) {
  return <Badge className={cn(KELAS_STATUS_ITEM[status], className)}>{LABEL_STATUS_ITEM[status]}</Badge>;
}

const KELAS_STATUS_CEK: Record<StatusCek, string> = {
  rencana: "bg-muted text-muted-foreground",
  berjalan: "bg-accent text-accent-foreground",
  selesai: "bg-primary text-primary-foreground",
};

export function BadgeStatusCek({ status }: { status: StatusCek }) {
  return <Badge className={KELAS_STATUS_CEK[status]}>{LABEL_STATUS_CEK[status]}</Badge>;
}
