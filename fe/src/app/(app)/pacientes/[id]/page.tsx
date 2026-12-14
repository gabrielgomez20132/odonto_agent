import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  CalendarPlus,
  Images,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  SmilePlus,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ConsentsPanel } from "@/components/consents/consents-panel";
import { PatientTimeline } from "@/components/patients/patient-timeline";
import { QuickNoteForm } from "@/components/patients/quick-note-form";
import { AccountPanel } from "@/components/treatments/account-panel";
import { TreatmentsPanel } from "@/components/treatments/treatments-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { age, displayName, formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { getClinicContext } from "@/server/clinic";
import { getPatient, getPatientTimeline, getRecentNotes } from "@/server/patients";
import { requireUser } from "@/server/session";
import { getConsentTemplates, getPatientConsents } from "@/server/consents";
import { getAccount, getTreatmentPlan, getTreatmentPlans } from "@/server/treatments";
import { requirePermission } from "@/server/permissions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const patient = await getPatient(id);
  return { title: patient ? displayName(patient) : "Paciente" };
}

const CONDITION_LABEL: Record<string, string> = {
  diabetes: "Diabetes",
  hipertension: "Hipertension",
  cardiopatia: "Cardiopatia",
  fiebreReumatica: "Fiebre reumatica",
  hepatitis: "Hepatitis",
  hiv: "HIV",
  asma: "Asma",
  epilepsia: "Epilepsia",
  anticoagulantes: "Anticoagulantes",
  bifosfonatos: "Bifosfonatos",
  embarazo: "Embarazo",
  lactancia: "Lactancia",
  tabaquismo: "Tabaquismo",
  alcoholismo: "Alcoholismo",
  problemasRenales: "Problemas renales",
  problemasTiroideos: "Problemas tiroideos",
  cancer: "Cancer",
  radioterapia: "Radioterapia",
  anemia: "Anemia",
  bruxismo: "Bruxismo",
};

export default async function PatientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("pacientes");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [user, patient] = await Promise.all([requireUser(), getPatient(id)]);
  if (!patient) notFound();

  const [timeline, notes, plans, account, context, consents, consentTemplates] = await Promise.all([
    getPatientTimeline(id),
    getRecentNotes(id),
    getTreatmentPlans(id),
    getAccount(id),
    getClinicContext(),
    getPatientConsents(id),
    getConsentTemplates(),
  ]);

  const pendingConsents = consents.filter((consent) => consent.status === "pendiente").length;

  // El plan que se muestra: el pedido por la URL o el mas reciente.
  const requestedPlan = typeof query.plan === "string" ? query.plan : undefined;
  const planId = requestedPlan ?? plans[0]?.id;
  const selectedPlan = planId ? await getTreatmentPlan(planId).catch(() => null) : null;

  const tab = typeof query.tab === "string" ? query.tab : "evolucion";

  const years = age(patient.birthDate);
  const primaryCoverage = patient.coverages.find((c) => c.isPrimary) ?? patient.coverages[0];
  const conditions = Object.entries(patient.medicalRecord?.conditions ?? {}).filter(([, value]) => value);
  const owes = account.balance > 0;

  return (
    <>
      <PageHeader
        title={displayName(patient)}
        description={[
          `HC ${patient.recordNumber ?? "-"}`,
          patient.docNumber ? `${patient.docType} ${patient.docNumber}` : null,
          years !== null ? `${years} anos` : null,
        ]
          .filter(Boolean)
          .join("  ·  ")}
        actions={
          <>
            {owes && (
              <Badge variant="destructive" className="h-9 px-3 text-sm">
                Debe {formatCurrency(account.balance)}
              </Badge>
            )}
            <Button variant="outline" asChild>
              <Link href={`/agenda?paciente=${patient.id}`}>
                <CalendarPlus /> Dar turno
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/odontograma/${patient.id}`}>
                <SmilePlus /> Odontograma
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/imagenes?paciente=${patient.id}`}>
                <Images /> Imagenes
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/pacientes/${patient.id}/editar`}>
                <Pencil /> Editar
              </Link>
            </Button>
          </>
        }
      />

      {patient.alerts.length > 0 && (
        <div className="mb-6 grid gap-2">
          {patient.alerts.map((alert) => (
            <Alert key={alert.id} variant={alert.severity === "critica" ? "destructive" : "warning"}>
              <AlertTriangle />
              <AlertTitle>{alert.label}</AlertTitle>
              {alert.detail && <AlertDescription>{alert.detail}</AlertDescription>}
            </Alert>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        {/* Columna izquierda: ficha fija */}
        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Datos de contacto</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <ContactRow icon={Phone} value={patient.mobile ?? patient.phone} empty="Sin telefono" />
              <ContactRow icon={Mail} value={patient.email} empty="Sin email" />
              <ContactRow
                icon={MapPin}
                value={[patient.address, patient.city].filter(Boolean).join(", ") || null}
                empty="Sin direccion"
              />
              <Separator className="my-1" />
              <div className="text-muted-foreground grid gap-1 text-xs">
                <span>Nacimiento: {formatDate(patient.birthDate)}</span>
                <span>Alta: {formatDate(patient.createdAt)}</span>
                <span>Recordatorios: {patient.remindersOptIn ? "activados" : "desactivados"}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cobertura</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {primaryCoverage ? (
                <>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="text-primary size-4" />
                    <span className="font-medium">{primaryCoverage.insurerName}</span>
                  </div>
                  {primaryCoverage.planName && <span className="text-muted-foreground">Plan {primaryCoverage.planName}</span>}
                  {primaryCoverage.memberNumber && (
                    <span className="text-muted-foreground">N° afiliado {primaryCoverage.memberNumber}</span>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">Particular (sin cobertura cargada)</span>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Antecedentes</CardTitle>
              <CardDescription>
                {patient.medicalRecord?.updatedAt
                  ? `Actualizado el ${formatDate(patient.medicalRecord.updatedAt)}`
                  : "Sin actualizar"}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {conditions.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {conditions.map(([key]) => (
                    <Badge key={key} variant="secondary">
                      {CONDITION_LABEL[key] ?? key}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-muted-foreground">Sin antecedentes marcados.</span>
              )}

              {patient.medicalRecord?.allergies && (
                <Field label="Alergias" value={patient.medicalRecord.allergies} highlight />
              )}
              {patient.medicalRecord?.currentMedication && (
                <Field label="Medicacion actual" value={patient.medicalRecord.currentMedication} />
              )}
              {patient.medicalRecord?.bloodType && <Field label="Grupo sanguineo" value={patient.medicalRecord.bloodType} />}
            </CardContent>
          </Card>
        </div>

        {/* Columna derecha: evolucion */}
        <Tabs defaultValue={tab}>
          <TabsList>
            <TabsTrigger value="evolucion">Evolucion</TabsTrigger>
            <TabsTrigger value="notas">Notas clinicas</TabsTrigger>
            <TabsTrigger value="tratamientos">
              Tratamientos
              {plans.length > 0 && (
                <Badge variant="secondary" className="ml-1">
                  {plans.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="consentimientos">
              Consentimientos
              {pendingConsents > 0 && (
                <Badge variant="warning" className="ml-1">
                  {pendingConsents}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="cuenta">
              Cuenta
              {owes && (
                <Badge variant="destructive" className="ml-1">
                  !
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="evolucion" className="mt-4 grid gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Nueva nota</CardTitle>
                <CardDescription>Queda registrada con tu nombre y la fecha de hoy.</CardDescription>
              </CardHeader>
              <CardContent>
                <QuickNoteForm patientId={patient.id} professionalId={user.professionalId} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Historia cronologica</CardTitle>
                <CardDescription>Turnos, practicas, estudios y evolucion en una sola linea.</CardDescription>
              </CardHeader>
              <CardContent>
                <PatientTimeline entries={timeline} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notas" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Ultimas notas</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {notes.length === 0 && <p className="text-muted-foreground text-sm">Todavia no hay notas cargadas.</p>}
                {notes.map((note) => (
                  <article key={note.id} className="rounded-lg border p-4">
                    <header className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="font-medium">{note.title ?? "Evolucion"}</span>
                      <time className="text-muted-foreground ml-auto text-xs">{formatDateTime(note.noteDate)}</time>
                    </header>
                    <p className="text-sm whitespace-pre-line">{note.content}</p>
                    <footer className="text-muted-foreground mt-2 text-xs">
                      {note.professionalName ?? note.authorName ?? "Equipo"}
                    </footer>
                  </article>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="tratamientos" className="mt-4">
            <TreatmentsPanel
              patientId={patient.id}
              plans={plans}
              selectedPlan={selectedPlan}
              practices={context.practices.map((practice) => ({
                id: practice.id,
                name: practice.name,
                code: practice.code,
                category: practice.category,
                requiresTooth: practice.requiresTooth,
                requiresSurfaces: practice.requiresSurfaces,
                basePrice: practice.basePrice,
              }))}
            />
          </TabsContent>

          <TabsContent value="consentimientos" className="mt-4">
            <ConsentsPanel
              patientId={patient.id}
              consents={consents}
              templates={consentTemplates}
              plans={plans}
            />
          </TabsContent>

          <TabsContent value="cuenta" className="mt-4">
            <AccountPanel patientId={patient.id} account={account} />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}

function ContactRow({
  icon: Icon,
  value,
  empty,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: string | null;
  empty: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <span className={value ? "" : "text-muted-foreground"}>{value ?? empty}</span>
    </div>
  );
}

function Field({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className={highlight ? "text-destructive font-medium" : ""}>{value}</span>
    </div>
  );
}
