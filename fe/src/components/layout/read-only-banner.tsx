"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Eye, Lock } from "lucide-react";
import { PERMISSION_MODULE_INFO, type PermissionModule, type RolePermissions } from "@odonto/be/contract";

/** Que seccion de Roles y permisos corresponde a cada pantalla. */
const ROUTES: [prefix: string, module: PermissionModule][] = [
  ["/agenda", "agenda"],
  ["/pacientes", "pacientes"],
  ["/odontograma", "odontograma"],
  ["/imagenes", "imagenes"],
  ["/caja", "caja"],
  ["/recordatorios", "recordatorios"],
  ["/asistente", "asistente"],
  ["/configuracion", "configuracion"],
];

/** Aviso arriba de la pantalla cuando el rol solo puede mirar esa seccion. */
export function ReadOnlyBanner({ permissions }: { permissions: RolePermissions }) {
  const pathname = usePathname();
  const section = ROUTES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1];
  if (!section || permissions[section] !== "ver") return null;

  const label = PERMISSION_MODULE_INFO.find((m) => m.id === section)?.label ?? section;
  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100 print:hidden">
      <Eye className="size-4 shrink-0" />
      <span>
        Tu rol puede ver <strong>{label}</strong> pero no modificarlo. Si necesitás cambiar algo, pedile el permiso
        a administración.
      </span>
    </div>
  );
}

/** Cuando se intenta abrir una seccion sin permiso se vuelve al panel con este aviso. */
export function NoAccessNotice() {
  const params = useSearchParams();
  if (params.get("error") !== "sin-permisos") return null;
  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100 print:hidden">
      <Lock className="size-4 shrink-0" />
      <span>Tu rol no tiene acceso a esa sección. Si la necesitás, pedile el permiso a administración.</span>
    </div>
  );
}
