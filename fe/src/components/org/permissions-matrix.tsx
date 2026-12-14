"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Info, Loader2, RotateCcw, Save } from "lucide-react";
import {
  EDITABLE_ROLES,
  PERMISSION_LEVEL_LABEL,
  PERMISSION_MODULE_INFO,
  ROLE_LABELS,
  type PermissionLevel,
  type PermissionMatrix,
  type PermissionModule,
  type PermissionsDto,
} from "@odonto/be/contract";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { savePermissions } from "@/server/actions/permissions";

type EditableRole = (typeof EDITABLE_ROLES)[number];

const LEVEL_STYLE: Record<PermissionLevel, string> = {
  ninguno: "text-muted-foreground",
  ver: "text-sky-700 dark:text-sky-300",
  editar: "text-emerald-700 dark:text-emerald-300 font-medium",
};

/** Grilla de secciones por roles: cada celda elige sin acceso, solo ver o ver y editar. */
export function PermissionsMatrix({ initial, isOwner }: { initial: PermissionsDto; isOwner: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState<PermissionMatrix>(initial.matrix);
  const [draft, setDraft] = useState<PermissionMatrix>(initial.matrix);
  const [isPending, startTransition] = useTransition();
  const editable = new Set(initial.editableRoles);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const atDefaults = useMemo(
    () => EDITABLE_ROLES.every((r) => JSON.stringify(draft[r]) === JSON.stringify(initial.defaults[r])),
    [draft, initial.defaults],
  );

  function setLevel(role: EditableRole, module: PermissionModule, level: PermissionLevel) {
    setDraft((current) => ({ ...current, [role]: { ...current[role], [module]: level } }));
  }

  function resetDefaults() {
    setDraft((current) => {
      const next = { ...current };
      for (const role of EDITABLE_ROLES) if (editable.has(role)) next[role] = { ...initial.defaults[role] };
      return next;
    });
  }

  function save() {
    startTransition(async () => {
      const roles = Object.fromEntries(EDITABLE_ROLES.filter((r) => editable.has(r)).map((r) => [r, draft[r]]));
      const result = await savePermissions({ roles });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSaved(result.data.matrix);
      setDraft(result.data.matrix);
      toast.success("Permisos guardados. Ya aplican para todos los usuarios.");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6">
      <Card className="py-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-muted-foreground w-[26%] px-4 py-3 text-left text-xs font-medium tracking-wide uppercase">
                  Sección
                </th>
                <th className="px-3 py-3 text-left">
                  <span className="text-sm font-semibold">{ROLE_LABELS.owner}</span>
                </th>
                {EDITABLE_ROLES.map((role) => (
                  <th key={role} className="px-3 py-3 text-left">
                    <span className="text-sm font-semibold">{ROLE_LABELS[role]}</span>
                    {!editable.has(role) && (
                      <span className="text-muted-foreground block text-[11px] font-normal">Solo lo cambia el dueño</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MODULE_INFO.map((info) => (
                <tr key={info.id} className="border-b last:border-0">
                  <td className="px-4 py-3 align-top">
                    <p className="font-medium">{info.label}</p>
                    <p className="text-muted-foreground text-xs leading-snug">{info.description}</p>
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Badge variant="secondary" className="mt-1.5">
                      Acceso total
                    </Badge>
                  </td>
                  {EDITABLE_ROLES.map((role) => {
                    const level = draft[role][info.id];
                    const changed = level !== saved[role][info.id];
                    return (
                      <td key={role} className="px-3 py-3 align-top">
                        <Select
                          value={level}
                          onValueChange={(value) => setLevel(role, info.id, value as PermissionLevel)}
                          disabled={!editable.has(role) || isPending}
                        >
                          <SelectTrigger
                            size="sm"
                            className={cn("w-full min-w-36", LEVEL_STYLE[level], changed && "ring-primary/40 ring-2")}
                            aria-label={`${info.label} para ${ROLE_LABELS[role]}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {info.levels.map((option) => (
                              <SelectItem key={option} value={option}>
                                {info.id === "voz" && option === "editar" ? "Puede usarlo" : PERMISSION_LEVEL_LABEL[option]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="outline" onClick={resetDefaults} disabled={atDefaults || isPending}>
          <RotateCcw /> Valores de fábrica
        </Button>
        <Button type="button" variant="ghost" onClick={() => setDraft(saved)} disabled={!dirty || isPending}>
          Descartar cambios
        </Button>
        <Button type="button" onClick={save} disabled={!dirty || isPending}>
          {isPending ? <Loader2 className="animate-spin" /> : <Save />} Guardar cambios
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="size-4" /> Cómo funciona
          </CardTitle>
          <CardDescription>Lo que conviene saber antes de cambiar algo.</CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground grid gap-2 text-sm">
          <p>
            <strong className="text-foreground">Sin acceso:</strong> la sección desaparece del menú y no se puede abrir.{" "}
            <strong className="text-foreground">Solo ver:</strong> se consulta pero no se guarda nada.{" "}
            <strong className="text-foreground">Ver y editar:</strong> uso completo.
          </p>
          <p>
            Se aplica en el servidor, no solo en el menú: aunque alguien escriba la dirección a mano, el sistema rechaza
            lo que su rol no tiene permitido. El agente de voz también lo respeta.
          </p>
          <p>
            El dueño siempre tiene acceso total, para que nunca quede nadie afuera de la configuración.{" "}
            {isOwner
              ? "Vos podés cambiar todos los roles, incluido Administrador."
              : "La fila de Administrador solo la puede cambiar el dueño."}{" "}
            Los usuarios y esta pantalla quedan siempre para administración.
          </p>
          <p>
            Algunas acciones delicadas siguen reservadas aunque el rol pueda editar la sección: reabrir un cierre de caja,
            archivar pacientes, editar plantillas de recordatorios y tomar una conversación del asistente quedan para
            administración; borrar imágenes, para los profesionales.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
