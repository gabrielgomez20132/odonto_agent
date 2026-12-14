import { formatNumber } from "@/lib/format";

type Point = { period: string; completed: number; missed: number; newPatients: number };

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function label(period: string): string {
  const [, month] = period.split("-");
  return MONTHS[Number(month) - 1] ?? period;
}

/**
 * Barras apiladas de turnos atendidos frente a los perdidos, mes a mes.
 * Se dibuja con CSS en vez de traer una libreria de graficos: son seis barras.
 * El area de la barra es un contenedor con altura definida y la barra se
 * posiciona absoluta dentro, para que los porcentajes resuelvan bien.
 */
export function ActivityChart({ data }: { data: Point[] }) {
  const max = Math.max(1, ...data.map((d) => d.completed + d.missed));

  return (
    <div className="grid gap-3">
      <div className="flex h-48 gap-3 pt-4">
        {data.map((point) => {
          const total = point.completed + point.missed;
          const completedShare = total > 0 ? (point.completed / total) * 100 : 0;
          const missedShare = total > 0 ? (point.missed / total) * 100 : 0;

          return (
            <div key={point.period} className="flex flex-1 flex-col gap-2">
              <div className="relative flex-1">
                <div
                  className="absolute inset-x-0 bottom-0"
                  style={{ height: `${(total / max) * 100}%`, minHeight: total > 0 ? 4 : 0 }}
                  title={`${point.completed} atendidos · ${point.missed} perdidos`}
                >
                  {total > 0 && (
                    <span className="text-muted-foreground absolute inset-x-0 -top-4 text-center text-xs tabular-nums">
                      {total}
                    </span>
                  )}
                  <div className="flex h-full flex-col justify-end overflow-hidden rounded-t-md">
                    <div className="bg-rose-400/70" style={{ height: `${missedShare}%` }} />
                    <div className="bg-primary" style={{ height: `${completedShare}%` }} />
                  </div>
                </div>
              </div>

              <span className="text-muted-foreground text-center text-xs capitalize">{label(point.period)}</span>
            </div>
          );
        })}
      </div>

      <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="bg-primary size-2.5 rounded-sm" /> Atendidos
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-rose-400/70" /> Ausentes o cancelados
        </span>
        <span className="ml-auto">
          Pacientes nuevos en el periodo: {formatNumber(data.reduce((acc, d) => acc + d.newPatients, 0))}
        </span>
      </div>
    </div>
  );
}
