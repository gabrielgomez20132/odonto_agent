"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changeMyPassword } from "@/server/actions/users";

/** Cada uno cambia la suya, sin pasar por un administrador. */
export function MyPasswordCard({ email }: { email: string }) {
  const [isPending, startTransition] = useTransition();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeat, setRepeat] = useState("");

  const coinciden = newPassword.length > 0 && newPassword === repeat;
  const puedeGuardar = currentPassword.length > 0 && newPassword.length >= 8 && coinciden;

  function submit() {
    startTransition(async () => {
      const result = await changeMyPassword({ currentPassword, newPassword });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Listo, tu contrasena cambio.");
      setCurrentPassword("");
      setNewPassword("");
      setRepeat("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Mi contrasena</CardTitle>
        <CardDescription>La de {email}. Cambiala vos, no hace falta pedirsela a nadie.</CardDescription>
      </CardHeader>

      <CardContent className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="mi-actual">Contrasena actual</Label>
          <Input
            id="mi-actual"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="mi-nueva">Contrasena nueva</Label>
            <Input
              id="mi-nueva"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="mi-repetir">Repetila</Label>
            <Input
              id="mi-repetir"
              type="password"
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          </div>
        </div>

        {repeat.length > 0 && !coinciden && (
          <p className="text-destructive text-xs">Las dos contrasenas nuevas no coinciden.</p>
        )}

        <div>
          <Button type="button" onClick={submit} disabled={isPending || !puedeGuardar}>
            {isPending && <Loader2 className="animate-spin" />}
            Cambiar mi contrasena
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
