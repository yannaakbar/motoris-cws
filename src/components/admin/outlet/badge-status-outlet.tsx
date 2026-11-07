import { Badge } from "@/components/ui/badge";
import type { StatusOutlet } from "@/lib/validasi/outlet";

export function BadgeStatusOutlet({ status }: { status: StatusOutlet }) {
  return status === "aktif" ? (
    <Badge className="bg-success text-success-foreground">Aktif</Badge>
  ) : (
    <Badge variant="secondary" className="text-muted-foreground">
      Nonaktif
    </Badge>
  );
}
