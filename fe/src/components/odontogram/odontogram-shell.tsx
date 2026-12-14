"use client";

import { useMemo, useState } from "react";
import { Baby, Plus } from "lucide-react";
import type {
  OdontogramDto,
  PerioExamDto,
  PerioExamSummaryDto,
  ToothFindingDto,
  ToothSurface,
} from "@odonto/be/contract";
import { EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FindingDialog, type FindingDialogState } from "./finding-dialog";
import { FindingsHistory } from "./findings-history";
import { OdontogramChart } from "./odontogram-chart";
import { OdontogramLegend } from "./odontogram-legend";
import { PeriodontalChart } from "./periodontal-chart";
import { PeriodontalEditor } from "./periodontal-editor";
import { ToothStateDialog } from "./tooth-state-dialog";

export function OdontogramShell({
  patientId,
  odontogram,
  perioExams,
  selectedExam,
  practices,
  professionals,
}: {
  patientId: string;
  odontogram: OdontogramDto;
  perioExams: PerioExamSummaryDto[];
  selectedExam: PerioExamDto | null;
  practices: { id: string; name: string; requiresTooth: boolean }[];
  professionals: { id: string; firstName: string; lastName: string }[];
}) {
  const [findingDialog, setFindingDialog] = useState<FindingDialogState>({ mode: "closed" });
  const [toothDialog, setToothDialog] = useState<number | null>(null);
  const [showPrimary, setShowPrimary] = useState(false);
  const [editingPerio, setEditingPerio] = useState<PerioExamDto | null | "new">(null);

  const teeth = useMemo(
    () => new Map(odontogram.teeth.map((t) => [t.toothNumber, t])),
    [odontogram.teeth],
  );

  const findingsByTooth = useMemo(() => {
    const map = new Map<number, ToothFindingDto[]>();
    for (const finding of odontogram.findings) {
      const list = map.get(finding.toothNumber) ?? [];
      list.push(finding);
      map.set(finding.toothNumber, list);
    }
    return map;
  }, [odontogram.findings]);

  const pending = odontogram.findings.filter(
    (f) => f.state === "diagnosticado" || f.state === "planificado" || f.state === "en_proceso",
  ).length;

  function openSurface(tooth: number, surface: ToothSurface) {
    setFindingDialog({ mode: "create", tooth, surface });
  }

  return (
    <>
      <Tabs defaultValue="odontograma" className="gap-4">
        <TabsList>
          <TabsTrigger value="odontograma">Odontograma</TabsTrigger>
          <TabsTrigger value="periodontograma">
            Periodontograma
            {perioExams.length > 0 && (
              <Badge variant="secondary" className="ml-1">
                {perioExams.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="historial">
            Historial
            {pending > 0 && (
              <Badge variant="destructive" className="ml-1">
                {pending}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* --- Odontograma --------------------------------------------- */}
        <TabsContent value="odontograma" className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Estado de las piezas</CardTitle>
              <CardDescription>
                Hace clic en una cara para cargar una caries o una obturacion, y en la raiz para
                marcar la pieza como ausente, con corona o implante.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="flex items-center justify-between gap-3">
                <OdontogramLegend />
                <div className="flex shrink-0 items-center gap-2">
                  <Baby className="text-muted-foreground size-4" />
                  <Label htmlFor="primary" className="text-xs font-normal">
                    Temporarias
                  </Label>
                  <Switch id="primary" checked={showPrimary} onCheckedChange={setShowPrimary} />
                </div>
              </div>

              <OdontogramChart
                teeth={teeth}
                findings={findingsByTooth}
                showPrimary={showPrimary}
                onSurfaceClick={openSurface}
                onToothClick={setToothDialog}
              />
            </CardContent>
          </Card>

          {pending > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pendiente de realizar</CardTitle>
                <CardDescription>Lo que quedo marcado en rojo en el grafico.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {odontogram.findings
                  .filter((f) => f.state !== "realizado" && f.state !== "anulado")
                  .map((finding) => (
                    <button
                      key={finding.id}
                      type="button"
                      onClick={() => setFindingDialog({ mode: "edit", tooth: finding.toothNumber, finding })}
                      className={cn(
                        "hover:bg-accent flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                      )}
                    >
                      <span className="font-medium tabular-nums">{finding.toothNumber}</span>
                      <span className="text-muted-foreground">{finding.finding}</span>
                    </button>
                  ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* --- Periodontograma ----------------------------------------- */}
        <TabsContent value="periodontograma" className="grid gap-4">
          {editingPerio !== null ? (
            <PeriodontalEditor
              patientId={patientId}
              professionals={professionals}
              exam={editingPerio === "new" ? undefined : editingPerio}
              onSaved={() => setEditingPerio(null)}
              onCancel={() => setEditingPerio(null)}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {perioExams.map((exam) => (
                    <a
                      key={exam.id}
                      href={`?perio=${exam.id}`}
                      className={cn(
                        "hover:bg-accent grid gap-0.5 rounded-lg border px-3 py-2 text-sm transition-colors",
                        selectedExam?.id === exam.id && "border-primary bg-primary/5",
                      )}
                    >
                      <span className="font-medium">{formatDate(exam.examDate)}</span>
                      <span className="text-muted-foreground text-xs">
                        Placa {exam.plaqueIndex ?? 0}% · Sangrado {exam.bleedingIndex ?? 0}% ·{" "}
                        {exam.deepSites} sitios ≥4mm
                      </span>
                    </a>
                  ))}
                </div>

                <Button size="sm" onClick={() => setEditingPerio("new")}>
                  <Plus /> Nuevo relevamiento
                </Button>
              </div>

              {selectedExam ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Relevamiento del {formatDate(selectedExam.examDate)}
                    </CardTitle>
                    <CardDescription>
                      {selectedExam.professionalName ?? "Sin profesional"} · indice de placa{" "}
                      {selectedExam.plaqueIndex ?? 0}% · indice de sangrado{" "}
                      {selectedExam.bleedingIndex ?? 0}%
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    <PeriodontalChart exam={selectedExam} />

                    {selectedExam.diagnosis && (
                      <div className="grid gap-1 rounded-lg border p-3">
                        <span className="text-muted-foreground text-xs">Diagnostico</span>
                        <p className="text-sm">{selectedExam.diagnosis}</p>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <Button size="sm" variant="outline" onClick={() => setEditingPerio(selectedExam)}>
                        Editar este relevamiento
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <EmptyState
                  title="Todavia no hay periodontogramas"
                  description="Un relevamiento carga la profundidad de sondaje de los seis sitios de cada pieza y dibuja la curva de la encia."
                  action={
                    <Button size="sm" onClick={() => setEditingPerio("new")}>
                      <Plus /> Cargar el primero
                    </Button>
                  }
                />
              )}
            </>
          )}
        </TabsContent>

        {/* --- Historial ----------------------------------------------- */}
        <TabsContent value="historial">
          <FindingsHistory
            patientId={patientId}
            findings={odontogram.findings}
            onEdit={(finding) => setFindingDialog({ mode: "edit", tooth: finding.toothNumber, finding })}
          />
        </TabsContent>
      </Tabs>

      <FindingDialog
        patientId={patientId}
        state={findingDialog}
        practices={practices}
        onOpenChange={(open) => !open && setFindingDialog({ mode: "closed" })}
      />

      <ToothStateDialog
        patientId={patientId}
        tooth={toothDialog}
        current={toothDialog ? teeth.get(toothDialog) : undefined}
        onOpenChange={(open) => !open && setToothDialog(null)}
      />
    </>
  );
}
