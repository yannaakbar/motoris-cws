"use client";

import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type InfoPassword = { nama: string; email: string | null; password: string };

// Password sementara hanya hidup di state ini; hilang saat dialog ditutup.
export function DialogPassword({ info, onTutup }: { info: InfoPassword | null; onTutup: () => void }) {
  const [tersalin, setTersalin] = useState(false);

  async function salin() {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.password);
      setTersalin(true);
      setTimeout(() => setTersalin(false), 2000);
    } catch {
      setTersalin(false);
    }
  }

  return (
    <Dialog
      open={!!info}
      onOpenChange={(buka) => {
        if (!buka) {
          setTersalin(false);
          onTutup();
        }
      }}
    >
      <DialogContent className="sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-md bg-accent text-accent-foreground">
              <KeyRound className="size-4" />
            </span>
            Password sementara
          </DialogTitle>
          <DialogDescription>
            Berikan ke <span className="font-medium text-foreground">{info?.nama}</span>
            {info?.email ? ` (${info.email})` : ""}. Password ini hanya ditampilkan sekali dan wajib
            diganti saat login pertama.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <code className="flex h-11 flex-1 items-center rounded-lg border bg-muted px-3 font-mono text-lg tracking-wider select-all">
            {info?.password}
          </code>
          <Button type="button" variant="outline" className="h-11" onClick={salin}>
            {tersalin ? <Check className="text-success" /> : <Copy />}
            {tersalin ? "Tersalin" : "Salin"}
          </Button>
        </div>
        <DialogFooter>
          <Button type="button" onClick={onTutup}>
            Selesai
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
