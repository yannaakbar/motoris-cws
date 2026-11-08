import { Badge } from "@/components/ui/badge";
import { LABEL_AKSI } from "@/lib/audit/label";
import type { AksiAudit } from "@/lib/validasi/sesi-audit";

const KELAS: Record<AksiAudit, string> = {
  INSERT: "bg-success/10 text-success",
  UPDATE: "bg-warning/10 text-warning",
  DELETE: "bg-destructive/10 text-destructive",
};

export function BadgeAksi({ aksi }: { aksi: AksiAudit }) {
  return <Badge className={KELAS[aksi]}>{LABEL_AKSI[aksi]}</Badge>;
}
