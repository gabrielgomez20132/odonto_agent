import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { PermissionsDto } from "@odonto/be/contract";
import { PageHeader } from "@/components/page-header";
import { PermissionsMatrix } from "@/components/org/permissions-matrix";
import { Button } from "@/components/ui/button";
import { api } from "@/server/api";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Roles y permisos" };

export default async function PermisosPage() {
  const me = await requireRole("admin");
  const data = await api.get<PermissionsDto>("/permissions");

  return (
    <>
      <PageHeader
        title="Roles y permisos"
        description="Qué puede ver y qué puede modificar cada rol. Los cambios aplican al instante para todos los usuarios de ese rol."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/configuracion/usuarios">Usuarios</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/configuracion">
                <ArrowLeft /> Volver
              </Link>
            </Button>
          </div>
        }
      />

      <PermissionsMatrix initial={data} isOwner={me.role === "owner"} />
    </>
  );
}
