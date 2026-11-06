"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PARAM_TUJUAN, type InfoLogin } from "@/lib/auth/konstanta";
import { masuk, type StateLogin } from "./actions";

const stateAwal: StateLogin = { pesan: null, email: "" };

export function FormLogin({ info, tujuan = null }: { info: InfoLogin | null; tujuan?: string | null }) {
  const [state, aksi, sedangProses] = useActionState(masuk, stateAwal);
  const [lihatPassword, setLihatPassword] = useState(false);

  const pesanTampil: InfoLogin | null = state.pesan
    ? { pesan: state.pesan, jenis: "galat" }
    : info;

  return (
    <form action={aksi} className="space-y-4" noValidate>
      {tujuan && <input type="hidden" name={PARAM_TUJUAN} value={tujuan} />}
      {pesanTampil && (
        <Alert
          variant={pesanTampil.jenis === "galat" ? "destructive" : "default"}
          aria-live="polite"
        >
          <AlertDescription>{pesanTampil.pesan}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          defaultValue={state.email}
          className="h-11"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={lihatPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            className="h-11 pr-11"
          />
          <button
            type="button"
            onClick={() => setLihatPassword((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
            aria-label={lihatPassword ? "Sembunyikan password" : "Tampilkan password"}
          >
            {lihatPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>

      <Button type="submit" className="h-11 w-full" disabled={sedangProses}>
        {sedangProses ? "Memproses..." : "Masuk"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Lupa password? Hubungi admin untuk reset.
      </p>
    </form>
  );
}
