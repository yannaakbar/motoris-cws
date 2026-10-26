"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { gantiPassword, type StateGantiPassword } from "./actions";

const stateAwal: StateGantiPassword = { pesan: null, galat: {} };

function FieldPassword({
  id,
  label,
  autoComplete,
  galat,
  lihat,
}: {
  id: string;
  label: string;
  autoComplete: string;
  galat?: string;
  lihat: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type={lihat ? "text" : "password"}
        autoComplete={autoComplete}
        required
        aria-invalid={galat ? true : undefined}
        aria-describedby={galat ? `${id}-galat` : undefined}
        className="h-11"
      />
      {galat && (
        <p id={`${id}-galat`} className="text-sm text-destructive">
          {galat}
        </p>
      )}
    </div>
  );
}

export function FormGantiPassword({ wajib }: { wajib: boolean }) {
  const [state, aksi, sedangProses] = useActionState(gantiPassword, stateAwal);
  const [lihat, setLihat] = useState(false);

  return (
    <form action={aksi} className="space-y-4" noValidate>
      {state.pesan && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{state.pesan}</AlertDescription>
        </Alert>
      )}

      {!wajib && (
        <FieldPassword
          id="password_lama"
          label="Password lama"
          autoComplete="current-password"
          galat={state.galat.password_lama}
          lihat={lihat}
        />
      )}
      <FieldPassword
        id="password_baru"
        label="Password baru"
        autoComplete="new-password"
        galat={state.galat.password_baru}
        lihat={lihat}
      />
      <FieldPassword
        id="konfirmasi"
        label="Ulangi password baru"
        autoComplete="new-password"
        galat={state.galat.konfirmasi}
        lihat={lihat}
      />

      <p className="text-sm text-muted-foreground">
        Minimal 8 karakter, berisi huruf dan angka.
      </p>

      <button
        type="button"
        onClick={() => setLihat((v) => !v)}
        className="flex items-center gap-2 text-sm text-muted-foreground"
      >
        {lihat ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        {lihat ? "Sembunyikan password" : "Tampilkan password"}
      </button>

      <Button type="submit" className="h-11 w-full" disabled={sedangProses}>
        {sedangProses ? "Menyimpan..." : "Simpan password baru"}
      </Button>
    </form>
  );
}
