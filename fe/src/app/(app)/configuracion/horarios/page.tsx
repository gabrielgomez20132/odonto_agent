import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ScheduleBlocksManager } from "@/components/org/schedule-blocks-manager";
import { WorkingHoursManager } from "@/components/org/working-hours-manager";
import { Button } from "@/components/ui/button";
import { getSchedule } from "@/server/schedule";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Horarios" };

export default async function HorariosPage() {
  await requirePermission("configuracion");
  const page = await getSchedule();

  return (
    <>
      <PageHeader
        title="Horarios y bloqueos"
        description="Cuando atiende cada profesional y cuando la agenda esta cerrada."
        actions={
          <Button variant="outline" asChild>
            <Link href="/configuracion">
              <ArrowLeft /> Volver
            </Link>
          </Button>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <WorkingHoursManager page={page} />
        <ScheduleBlocksManager page={page} />
      </div>
    </>
  );
}
