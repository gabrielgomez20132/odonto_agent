"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  USER_ROLES,
  type UserDetailDto,
  type UserRoleValue,
  type UsersPageDto,
} from "@odonto/be/contract";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { createUser, deleteUser, resetUserPassword, updateUser } from "@/server/actions/users";

const ROLE_RANK: Record<UserRoleValue, number> = {
  owner: 100,
  admin: 80,
  odontologo: 60,
  asistente: 40,
  recepcion: 30,
};

const SIN_PROFESIONAL = "ninguno";

function fecha(iso: string | null) {
  if (!iso) return "Nunca entro";
  return new Date(iso).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Quien entra al sistema. El alta no manda mails: se le pone una contrasena
 * ahi mismo y la persona la cambia cuando entra.
 */
export function UsersManager({ page }: { page: UsersPageDto }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<UserDetailDto | "nuevo" | null>(null);
  const [changingPassword, setChangingPassword] = useState<UserDetailDto | null>(null);

  const asignables = USER_ROLES.filter(
    (role) => ROLE_RANK[role] <= ROLE_RANK[page.maxAssignableRole],
  );

  function remove(user: UserDetailDto) {
    startTransition(async () => {
      const result = await deleteUser(user.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Usuario borrado.");
      router.refresh();
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Usuarios</CardTitle>
          <CardDescription>
            Quien puede entrar al sistema y con que permisos. Un usuario inactivo no entra mas, pero
            su historia queda.
          </CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => setEditing("nuevo")}>
              <Plus /> Nuevo usuario
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-3">
          {page.users.map((user) => (
            <article key={user.id} className="rounded-lg border p-4">
              <header className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{user.name ?? user.email}</span>
                <Badge variant="outline">{ROLE_LABELS[user.role]}</Badge>
                {user.isYou && <Badge variant="secondary">Sos vos</Badge>}
                {!user.isActive && <Badge variant="secondary">Sin acceso</Badge>}
                <span className="text-muted-foreground ml-auto text-xs">
                  {user.lastLoginAt ? `Ultimo ingreso ${fecha(user.lastLoginAt)}` : "Nunca entro"}
                </span>
              </header>

              <p className="text-muted-foreground mt-1 text-sm">
                {user.email}
                {user.professionalName ? ` · agenda de ${user.professionalName}` : ""}
              </p>

              <div className="mt-3 flex flex-wrap gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditing(user)}>
                  <Pencil /> Editar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setChangingPassword(user)}>
                  <KeyRound /> Contrasena
                </Button>
                {user.deleteBlockedReason === null ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={isPending}
                    onClick={() => remove(user)}
                  >
                    <Trash2 /> Borrar
                  </Button>
                ) : (
                  <span className="text-muted-foreground self-center px-2 text-xs">
                    {user.deleteBlockedReason}
                  </span>
                )}
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <UserDialog
        user={editing}
        roles={asignables}
        linkable={page.linkableProfessionals}
        onOpenChange={() => setEditing(null)}
      />

      <ResetPasswordDialog user={changingPassword} onOpenChange={() => setChangingPassword(null)} />
    </>
  );
}

function UserDialog({
  user,
  roles,
  linkable,
  onOpenChange,
}: {
  user: UserDetailDto | "nuevo" | null;
  roles: UserRoleValue[];
  linkable: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
}) {
  const isNew = user === "nuevo";

  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nuevo usuario" : "Editar usuario"}</DialogTitle>
          <DialogDescription>
            {isNew
              ? "Le ponés una contrasena ahora y se la pasás. Cuando entre, la cambia desde su perfil."
              : "El email no se cambia: es con lo que entra."}
          </DialogDescription>
        </DialogHeader>

        {user !== null && (
          <UserForm
            user={isNew ? null : user}
            roles={roles}
            linkable={linkable}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function UserForm({
  user,
  roles,
  linkable,
  onDone,
}: {
  user: UserDetailDto | null;
  roles: UserRoleValue[];
  linkable: { id: string; name: string }[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRoleValue>(user?.role ?? "recepcion");
  const [professionalId, setProfessionalId] = useState(user?.professionalId ?? SIN_PROFESIONAL);
  const [isActive, setIsActive] = useState(user?.isActive ?? true);

  // Al editar, el profesional ya vinculado no viene en la lista de libres.
  const opciones = user?.professionalId
    ? [{ id: user.professionalId, name: user.professionalName ?? "Profesional" }, ...linkable]
    : linkable;

  const puedeGuardar = user
    ? name.trim().length >= 2
    : name.trim().length >= 2 && email.trim().length > 3 && password.length >= 8;

  function submit() {
    startTransition(async () => {
      const vinculo = professionalId === SIN_PROFESIONAL ? null : professionalId;

      const result = user
        ? await updateUser(user.id, { name: name.trim(), role, isActive, professionalId: vinculo })
        : await createUser({
            name: name.trim(),
            email: email.trim(),
            password,
            role,
            isActive,
            professionalId: vinculo,
          });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(user ? "Usuario guardado." : "Usuario dado de alta.");
      onDone();
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="user-name">Nombre y apellido</Label>
          <Input id="user-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="user-email">Email</Label>
          <Input
            id="user-email"
            type="email"
            autoComplete="off"
            value={email}
            disabled={user !== null}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {user === null && (
          <div className="grid gap-2">
            <Label htmlFor="user-password">Contrasena</Label>
            <Input
              id="user-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <span className="text-muted-foreground text-xs">Al menos 8 caracteres.</span>
          </div>
        )}

        <div className="grid gap-2">
          <Label htmlFor="user-role">Rol</Label>
          <Select value={role} onValueChange={(value) => setRole(value as UserRoleValue)}>
            <SelectTrigger id="user-role" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((option) => (
                <SelectItem key={option} value={option}>
                  {ROLE_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-xs">{ROLE_DESCRIPTIONS[role]}</span>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="user-professional">Profesional vinculado</Label>
          <Select value={professionalId} onValueChange={setProfessionalId}>
            <SelectTrigger id="user-professional" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SIN_PROFESIONAL}>Ninguno</SelectItem>
              {opciones.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-xs">
            Vinculalo para que la agenda le abra directo en la suya.
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <div className="grid gap-0.5">
            <Label htmlFor="user-active" className="font-normal">
              Puede entrar
            </Label>
            <span className="text-muted-foreground text-xs">
              Si lo apagás, deja de entrar pero no se pierde nada de lo que hizo.
            </span>
          </div>
          <Switch id="user-active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || !puedeGuardar}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}

function ResetPasswordDialog({
  user,
  onOpenChange,
}: {
  user: UserDetailDto | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Contrasena nueva</DialogTitle>
          <DialogDescription>
            {user?.name ?? user?.email} entra con esta contrasena desde el proximo ingreso.
          </DialogDescription>
        </DialogHeader>
        {user && <ResetPasswordForm user={user} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordForm({ user, onDone }: { user: UserDetailDto; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [password, setPassword] = useState("");

  function submit() {
    startTransition(async () => {
      const result = await resetUserPassword(user.id, { password });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Contrasena cambiada. Pasasela por un medio seguro.");
      onDone();
    });
  }

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="reset-password">Contrasena</Label>
        <Input
          id="reset-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <span className="text-muted-foreground text-xs">Al menos 8 caracteres.</span>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending || password.length < 8}>
          {isPending && <Loader2 className="animate-spin" />}
          Cambiar
        </Button>
      </DialogFooter>
    </>
  );
}
