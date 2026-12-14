"use client";

import type { PerioExamDto, PerioMeasurementDto } from "@odonto/be/contract";
import { cn } from "@/lib/utils";
import { LOWER_PERMANENT, UPPER_PERMANENT } from "./tooth-geometry";

/**
 * Periodontograma clasico: por cada pieza se grafican los tres sitios
 * vestibulares y los tres palatinos o linguales.
 *
 * La linea fina es el margen gingival y la gruesa el fondo de la bolsa; el
 * area sombreada entre las dos es la bolsa. Cuando el margen queda por debajo
 * del limite amelocementario (la linea punteada, el cero) hay recesion.
 */

const COL = 14; // ancho de cada sitio en px
const MM = 6; // altura de un milimetro
const CEJ = 44; // altura del limite amelocementario dentro del SVG
const HEIGHT = 96;

/** Una bolsa de 4 mm o mas es el umbral clinico que se marca en rojo. */
const DEEP = 4;

type Aspect = "vestibular" | "palatino";

export function PeriodontalChart({ exam }: { exam: PerioExamDto }) {
  const byTooth = new Map(exam.measurements.map((m) => [m.toothNumber, m]));

  return (
    <div className="grid gap-6">
      <Arch title="Arcada superior" teeth={UPPER_PERMANENT} byTooth={byTooth} />
      <Arch title="Arcada inferior" teeth={LOWER_PERMANENT} byTooth={byTooth} />
    </div>
  );
}

function Arch({
  title,
  teeth,
  byTooth,
}: {
  title: string;
  teeth: number[];
  byTooth: Map<number, PerioMeasurementDto>;
}) {
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-medium">{title}</h3>

      <div className="overflow-x-auto">
        <div className="min-w-max">
          <Aspect3 aspect="vestibular" teeth={teeth} byTooth={byTooth} />
          <ToothNumbers teeth={teeth} />
          <Aspect3 aspect="palatino" teeth={teeth} byTooth={byTooth} />
        </div>
      </div>
    </section>
  );
}

function ToothNumbers({ teeth }: { teeth: number[] }) {
  return (
    <div className="flex border-y py-1">
      {teeth.map((tooth) => (
        <div
          key={tooth}
          className="text-muted-foreground shrink-0 text-center text-[10px] font-medium tabular-nums"
          style={{ width: COL * 3 }}
        >
          {tooth}
        </div>
      ))}
    </div>
  );
}

function Aspect3({
  aspect,
  teeth,
  byTooth,
}: {
  aspect: Aspect;
  teeth: number[];
  byTooth: Map<number, PerioMeasurementDto>;
}) {
  // Los tres primeros sitios son vestibulares y los tres ultimos palatinos.
  const offset = aspect === "vestibular" ? 0 : 3;
  const width = teeth.length * 3 * COL;

  type Point = { x: number; margin: number; depth: number; bleeding: boolean; missing: boolean };

  const points: Point[] = [];
  teeth.forEach((tooth, toothIndex) => {
    const m = byTooth.get(tooth);
    for (let site = 0; site < 3; site++) {
      const index = offset + site;
      points.push({
        x: (toothIndex * 3 + site) * COL + COL / 2,
        margin: m?.gingivalMargin?.[index] ?? 0,
        depth: m?.probingDepth?.[index] ?? 0,
        bleeding: m?.bleeding?.[index] ?? false,
        missing: m?.isMissing ?? true,
      });
    }
  });

  const present = points.filter((p) => !p.missing);
  const marginY = (p: Point) => CEJ - p.margin * MM;
  const bottomY = (p: Point) => CEJ - p.margin * MM + p.depth * MM;

  const line = (pick: (p: Point) => number) =>
    present.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${pick(p)}`).join(" ");

  const area =
    present.length > 0
      ? `${line(marginY)} ${present
          .slice()
          .reverse()
          .map((p) => `L${p.x},${bottomY(p)}`)
          .join(" ")} Z`
      : "";

  return (
    <div className="grid gap-0.5 py-1">
      <span className="text-muted-foreground text-[10px] tracking-wide uppercase">
        {aspect === "vestibular" ? "Vestibular" : "Palatino / lingual"}
      </span>

      {/* Profundidad de sondaje, sitio por sitio */}
      <div className="flex">
        {teeth.map((tooth) => {
          const m = byTooth.get(tooth);
          return (
            <div key={tooth} className="flex shrink-0" style={{ width: COL * 3 }}>
              {[0, 1, 2].map((site) => {
                const depth = m?.probingDepth?.[offset + site];
                const bleeds = m?.bleeding?.[offset + site] ?? false;
                return (
                  <span
                    key={site}
                    style={{ width: COL }}
                    className={cn(
                      "text-center text-[10px] tabular-nums",
                      m?.isMissing && "text-muted-foreground/40",
                      depth !== undefined && depth >= DEEP && "font-bold text-rose-600",
                      bleeds && "underline decoration-rose-500 decoration-2",
                    )}
                  >
                    {m?.isMissing ? "-" : (depth ?? "")}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        width={width}
        height={HEIGHT}
        className="overflow-visible"
        role="img"
        aria-label={`Grafico periodontal ${aspect}`}
      >
        {/* Limite amelocementario: el cero de la medicion */}
        <line
          x1={0}
          y1={CEJ}
          x2={width}
          y2={CEJ}
          className="stroke-muted-foreground/50"
          strokeDasharray="3 3"
          strokeWidth={1}
        />

        {/* Las piezas que no se relevaron quedan grises, para no confundirlas
            con una pieza medida y sana. */}
        {teeth.map((tooth, i) =>
          byTooth.has(tooth) ? null : (
            <rect
              key={`gap-${tooth}`}
              x={i * 3 * COL}
              y={0}
              width={COL * 3}
              height={HEIGHT}
              className="fill-muted/40"
            />
          ),
        )}

        {/* Separadores entre piezas */}
        {teeth.map((tooth, i) => (
          <line
            key={tooth}
            x1={i * 3 * COL}
            y1={0}
            x2={i * 3 * COL}
            y2={HEIGHT}
            className="stroke-border"
            strokeWidth={1}
          />
        ))}

        {present.length > 1 && (
          <>
            <path d={area} className="fill-rose-500/15" />
            <path d={line(marginY)} fill="none" className="stroke-pink-500" strokeWidth={1.2} />
            <path d={line(bottomY)} fill="none" className="stroke-rose-600" strokeWidth={2} />
          </>
        )}

        {/* Sangrado al sondaje */}
        {present
          .filter((p) => p.bleeding)
          .map((p, i) => (
            <circle key={i} cx={p.x} cy={marginY(p) - 5} r={2.4} className="fill-rose-600" />
          ))}
      </svg>
    </div>
  );
}
