import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { RemindersPanel } from "@/components/reminders/reminders-panel";
import { getReminderQueue, getReminderStatus, getReminderTemplates } from "@/server/reminders";
import { requireUser } from "@/server/session";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Recordatorios" };

export default async function RemindersPage() {
  await requirePermission("recordatorios");
  await requireUser();

  const [status, templates, queue] = await Promise.all([
    getReminderStatus(),
    getReminderTemplates(),
    getReminderQueue(),
  ]);

  return (
    <>
      <PageHeader
        title="Recordatorios"
        description="Mensajes automaticos al celular del paciente para bajar el ausentismo, sin llamados manuales."
      />

      <RemindersPanel status={status} templates={templates} queue={queue} />
    </>
  );
}
