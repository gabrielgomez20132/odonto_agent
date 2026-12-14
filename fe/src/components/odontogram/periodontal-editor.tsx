"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { PerioExamDto, PerioMeasurementValues } from "@odonto/be/contract";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { savePerioExam } from "@/server/actions/odontogram";
import { LOWER_PERMANENT, UPPER_PERMANENT } from "./tooth-geometry";

const SITES = 6;
const ALL_TEETH = [...UPPER_PERMANENT, ...LOWER_PERMANENT];

type Row = {
  probingDepth: string[];
  gingivalMargin: string[];
  bleeding: boolean[];
  plaque: boolean[];
  mobility: number;
  furcation: number;
  isMissing: boolean;
};

function emptyRow(): Row {
  return {
    probingDepth: Array(SITES).fill(""),
    gingivalMargin: Array(SITES).fill(""),
    bleeding: Array(SITES).fill(false),
    plaque: Array(SITES).fill(false),
    mobility: 0,
    furcation: 0,
    isMissing: false,
  };
}

function rowsFrom(exam?: PerioExamDto): Record<number, Row> {
  const rows: Record<number, Row> = {};
  for (const tooth of ALL_TEETH) rows[tooth] = emptyRow();

  for (const m of exam?.measurements ?? []) {
    rows[m.toothNumber] = {
      probingDepth: m.probingDepth.map((v) => (v ? String(v) : "")),
      gingivalMargin: m.gingivalMargin.map((v) => (v ? String(v) : "")),
      bleeding: [...m.bleeding],
      plaque: [...m.plaque],
      mobility: m.mobility,
      furcation: m.furcation,
      isMissing: m.isMissing,
    };
  }

  return rows;
}

/**
 * Carga del relevamiento periodontal. Son seis sitios por pieza, asi que la
 * entrada esta pensada para el teclado: al escribir un valor el foco salta
 * solo al siguiente sitio y no hay que ir con el mouse.
 */
export function PeriodontalEditor({
  patientId,
  professionals,
  exam,
  onSaved,
  onCancel,
}: {
  patientId: string;
  professionals: { id: string; firstName: string; lastName: string }[];
  exam?: PerioExamDto;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const [rows, setRows] = useState<Record<number, Row>>(() => rowsFrom(exam));
  const [examDate, setExamDate] = useState(exam?.examDate ?? new Date().toISOString().slice(0, 10));
  const [professionalId, setProfessionalId] = useState(exam?.professionalId ?? "sin-profesional");
  const [diagnosis, setDiagnosis] = useState(exam?.diagnosis ?? "");
  const [notes, setNotes] = useState(exam?.notes ?? "");
  const [showMargin, setShowMargin] = useState(false);

  const update = (tooth: number, patch: Partial<Row>) =>
    setRows((current) => ({ ...current, [tooth]: { ...current[tooth]!, ...patch } }));

  const setAt = <K extends "probingDepth" | "gingivalMargin">(
    tooth: number,
    key: K,
    site: number,
    value: string,
  ) => {
    const next = [...rows[tooth]![key]];
    next[site] = value;
    update(tooth, { [key]: next } as Partial<Row>);
  };

  const toggleAt = (tooth: number, key: "bleeding" | "plaque", site: number) => {
    const next = [...rows[tooth]![key]];
    next[site] = !next[site];
    update(tooth, { [key]: next } as Partial<Row>);
  };

  /** Indices calculados en vivo, para ver el efecto mientras se carga. */
  const summary = useMemo(() => {
    const present = ALL_TEETH.filter((t) => !rows[t]!.isMissing);
    const totalSites = present.length * SITES;
    if (totalSites === 0) return { plaque: 0, bleeding: 0, deep: 0, measured: 0 };

    let plaque = 0;
    let bleeding = 0;
    let deep = 0;
    let measured = 0;

    for (const tooth of present) {
      const row = rows[tooth]!;
      plaque += row.plaque.filter(Boolean).length;
      bleeding += row.bleeding.filter(Boolean).length;
      for (const value of row.probingDepth) {
        if (value === "") continue;
        measured++;
        if (Number(value) >= 4) deep++;
      }
    }

    return {
      plaque: Math.round((plaque / totalSites) * 100),
      bleeding: Math.round((bleeding / totalSites) * 100),
      deep,
      measured,
    };
  }, [rows]);

  function submit() {
    const measurements: PerioMeasurementValues[] = ALL_TEETH.filter((tooth) => {
      const row = rows[tooth]!;
      // Se guardan las piezas medidas y las marcadas como ausentes; el resto
      // simplemente no se relevo.
      return row.isMissing || row.probingDepth.some((v) => v !== "");
    }).map((tooth) => {
      const row = rows[tooth]!;
      return {
        toothNumber: tooth,
        probingDepth: row.probingDepth.map((v) => (v === "" ? 0 : Number(v))),
        gingivalMargin: row.gingivalMargin.map((v) => (v === "" ? 0 : Number(v))),
        bleeding: row.bleeding,
        plaque: row.plaque,
        suppuration: Array(SITES).fill(false),
        mobility: row.mobility,
        furcation: row.furcation,
        isMissing: row.isMissing,
        implant: false,
      };
    });

    if (measurements.length === 0) {
      toast.error("Carga al menos una pieza antes de guardar.");
      return;
    }

    startTransition(async () => {
      const result = await savePerioExam(
        patientId,
        {
          examDate,
          professionalId: professionalId === "sin-profesional" ? null : professionalId,
          diagnosis: diagnosis.trim() || undefined,
          notes: notes.trim() || undefined,
          measurements,
        },
        exam?.id,
      );

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Periodontograma guardado.");
      onSaved();
      router.refresh();
    });
  }

  let inputIndex = 0;

  const toothRow = (tooth: number) => {
    const row = rows[tooth]!;

    return (
      <tr key={tooth} className={cn("border-b", row.isMissing && "opacity-40")}>
        <td className="bg-background sticky left-0 px-2 py-1 text-xs font-medium tabular-nums">{tooth}</td>

        {Array.from({ length: SITES }, (_, site) => {
          const index = inputIndex++;
          return (
            <td key={`pd-${site}`} className="px-px py-1">
              <input
                ref={(el) => {
                  inputs.current[index] = el;
                }}
                inputMode="numeric"
                maxLength={2}
                disabled={row.isMissing}
                value={row.probingDepth[site]}
                onChange={(event) => {
                  const value = event.target.value.replace(/\D/g, "");
                  setAt(tooth, "probingDepth", site, value);
                  // Con un digito de 2 a 9 ya no hay ambiguedad: se salta solo.
                  if (value.length === 2 || (value.length === 1 && Number(value) >= 2)) {
                    inputs.current[index + 1]?.focus();
                    inputs.current[index + 1]?.select();
                  }
                }}
                className={cn(
                  "border-input h-7 w-7 rounded border text-center text-xs tabular-nums outline-none",
                  "focus:border-ring focus:ring-ring/50 focus:ring-2",
                  Number(row.probingDepth[site]) >= 4 && "border-rose-400 bg-rose-50 font-bold text-rose-700",
                )}
                aria-label={`Profundidad sitio ${site + 1} de la pieza ${tooth}`}
              />
            </td>
          );
        })}

        {showMargin &&
          Array.from({ length: SITES }, (_, site) => (
            <td key={`gm-${site}`} className="px-px py-1">
              <input
                inputMode="numeric"
                maxLength={3}
                disabled={row.isMissing}
                value={row.gingivalMargin[site]}
                onChange={(event) =>
                  setAt(tooth, "gingivalMargin", site, event.target.value.replace(/[^\d-]/g, ""))
                }
                className="border-input focus:border-ring h-7 w-7 rounded border text-center text-xs tabular-nums outline-none"
                aria-label={`Margen gingival sitio ${site + 1} de la pieza ${tooth}`}
              />
            </td>
          ))}

        {(["bleeding", "plaque"] as const).map((key) => (
          <td key={key} className="px-1 py-1">
            <div className="flex gap-0.5">
              {Array.from({ length: SITES }, (_, site) => (
                <button
                  key={site}
                  type="button"
                  disabled={row.isMissing}
                  onClick={() => toggleAt(tooth, key, site)}
                  aria-pressed={row[key][site]}
                  aria-label={`${key === "bleeding" ? "Sangrado" : "Placa"} sitio ${site + 1} de la pieza ${tooth}`}
                  className={cn(
                    "size-4 rounded-full border transition-colors",
                    row[key][site]
                      ? key === "bleeding"
                        ? "border-rose-600 bg-rose-600"
                        : "border-amber-500 bg-amber-500"
                      : "border-input hover:bg-accent",
                  )}
                />
              ))}
            </div>
          </td>
        ))}

        <td className="px-1 py-1">
          <select
            value={row.mobility}
            disabled={row.isMissing}
            onChange={(event) => update(tooth, { mobility: Number(event.target.value) })}
            className="border-input h-7 rounded border bg-transparent px-1 text-xs"
            aria-label={`Movilidad de la pieza ${tooth}`}
          >
            {[0, 1, 2, 3].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </td>

        <td className="px-2 py-1">
          <input
            type="checkbox"
            checked={row.isMissing}
            onChange={(event) => update(tooth, { isMissing: event.target.checked })}
            aria-label={`Pieza ${tooth} ausente`}
            className="size-4"
          />
        </td>
      </tr>
    );
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{exam ? "Editar" : "Nuevo"} periodontograma</CardTitle>
          <CardDescription>
            Escribi la profundidad de sondaje en milimetros; el foco pasa solo al sitio siguiente.
            Los circulos marcan sangrado y placa.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="exam-date">Fecha</Label>
            <Input id="exam-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="exam-prof">Profesional</Label>
            <Select value={professionalId} onValueChange={setProfessionalId}>
              <SelectTrigger id="exam-prof">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sin-profesional">Sin asignar</SelectItem>
                {professionals.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.lastName}, {p.firstName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-end justify-between gap-3 rounded-lg border px-3 py-2">
            <Label htmlFor="show-margin" className="font-normal">
              Cargar margen gingival
            </Label>
            <Switch id="show-margin" checked={showMargin} onCheckedChange={setShowMargin} />
          </div>
        </CardContent>
      </Card>

      <Card className="py-0">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full border-collapse text-left">
            <thead className="bg-muted/40 sticky top-0">
              <tr className="text-muted-foreground text-[10px] tracking-wide uppercase">
                <th className="bg-muted/40 sticky left-0 px-2 py-2">Pieza</th>
                <th colSpan={SITES} className="px-1 py-2 text-center">
                  Profundidad de sondaje (mm)
                </th>
                {showMargin && (
                  <th colSpan={SITES} className="px-1 py-2 text-center">
                    Margen gingival
                  </th>
                )}
                <th className="px-1 py-2 text-center">Sangrado</th>
                <th className="px-1 py-2 text-center">Placa</th>
                <th className="px-1 py-2">Mov.</th>
                <th className="px-2 py-2">Ausente</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-muted/20">
                <td colSpan={20} className="px-2 py-1 text-xs font-medium">
                  Arcada superior
                </td>
              </tr>
              {UPPER_PERMANENT.map(toothRow)}
              <tr className="bg-muted/20">
                <td colSpan={20} className="px-2 py-1 text-xs font-medium">
                  Arcada inferior
                </td>
              </tr>
              {LOWER_PERMANENT.map(toothRow)}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Metric label="Indice de placa" value={`${summary.plaque}%`} />
            <Metric label="Indice de sangrado" value={`${summary.bleeding}%`} />
            <Metric label="Sitios de 4 mm o mas" value={String(summary.deep)} highlight={summary.deep > 0} />
            <Metric label="Sitios medidos" value={String(summary.measured)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="diagnosis">Diagnostico</Label>
            <Textarea
              id="diagnosis"
              rows={2}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="Periodontitis estadio II grado B localizada..."
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="perio-notes">Notas</Label>
            <Textarea id="perio-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={submit} disabled={isPending}>
          {isPending && <Loader2 className="animate-spin" />}
          Guardar periodontograma
        </Button>
      </div>
    </div>
  );
}

function Metric({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <span className={cn("text-xl font-semibold tabular-nums", highlight && "text-rose-600")}>{value}</span>
      <span className="text-muted-foreground block text-xs">{label}</span>
    </div>
  );
}
