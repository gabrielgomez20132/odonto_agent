import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { MyPasswordCard } from "@/components/org/my-password-card";
import { UsersManager } from "@/components/org/users-manager";
import { Button } from "@/components/ui/button";
import { getUsers } from "@/server/users";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Usuarios" };

export default async function UsuariosPage() {
  const me = await requireRole("admin");
  const page = await getUsers();

  return (
    <>
      <PageHeader
        title="Usuarios y permisos"
        description="Quien entra al sistema, con que rol y de que profesional ve la agenda."
        actions={
          <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/configuracion/permisos">Roles y permisos</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/configuracion">
              <ArrowLeft /> Volver
            </Link>
          </Button>
          </div>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <UsersManager page={page} />
        <MyPasswordCard email={me.email} />
      </div>
    </>
  );
}
