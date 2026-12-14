import { CalendarDays, FileSignature, ImageIcon, NotebookPen, Stethoscope, Wallet } from "lucide-react";
import type { TimelineEntryDto } from "@odonto/be/contract";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const KIND_META = {
  nota: { label: "Evolucion", icon: NotebookPen, className: "bg-primary/10 text-primary" },
  turno: { label: "Turno", icon: CalendarDays, className: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  practica: {
    label: "Practica",
    icon: Stethoscope,
    className: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  estudio: {
    label: "Estudio",
    icon: ImageIcon,
    className: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  consentimiento: {
    label: "Consentimiento",
    icon: FileSignature,
    className: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
  cargo: {
    label: "Cargo",
    icon: Wallet,
    className: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  pago: {
    label: "Pago",
    icon: Wallet,
    className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
} as const;

/**
 * Linea de tiempo unificada: notas, turnos, practicas, estudios y tambien la
 * plata. Asi la evolucion cuenta la historia completa de la consulta: que se
 * hizo, cuanto se le cobro y cuanto dejo pago.
 */
export function PatientTimeline({ entries }: { entries: TimelineEntryDto[] }) {
  if (entries.length === 0) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
        Todavia no hay movimientos registrados para este paciente.
      </p>
    );
  }

  return (
    <ol className="relative grid gap-0">
      {entries.map((entry, index) => {
        const meta = KIND_META[entry.kind] ?? KIND_META.nota;
        const Icon = meta.icon;
        const isLast = index === entries.length - 1;
        const isMoney = entry.kind === "cargo" || entry.kind === "pago";

        return (
          <li key={`${entry.kind}-${entry.id}`} className="relative grid grid-cols-[2rem_1fr] gap-3 pb-5">
            <div className="flex flex-col items-center">
              <span className={cn("flex size-8 items-center justify-center rounded-full", meta.className)}>
                <Icon className="size-4" />
              </span>
              {!isLast && <span className="bg-border mt-1 w-px flex-1" aria-hidden />}
            </div>

            <div className="min-w-0 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{entry.title}</span>
                <Badge variant="outline" className="text-[10px]">
                  {meta.label}
                </Badge>

                {isMoney && entry.amount !== null && (
                  <span
                    className={cn(
                      "text-sm font-semibold tabular-nums",
                      entry.kind === "pago"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400",
                    )}
                  >
                    {entry.kind === "pago" ? "+" : ""}
                    {formatCurrency(Math.abs(entry.amount))}
                  </span>
                )}

                <time className="text-muted-foreground ml-auto text-xs" dateTime={new Date(entry.at).toISOString()}>
                  {formatDateTime(entry.at)}
                </time>
              </div>

              {entry.detail && <p className="text-muted-foreground mt-1 text-sm whitespace-pre-line">{entry.detail}</p>}
              {entry.professional && <p className="text-muted-foreground mt-1 text-xs">{entry.professional}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
