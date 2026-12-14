"use client";

import { useMemo } from "react";
import {
  FINDING_LABEL,
  SURFACE_LABEL,
  TOOTH_STATUS_LABEL,
  isPending,
  type ToothFindingDto,
  type ToothStateDto,
  type ToothSurface,
} from "@odonto/be/contract";
import { cn } from "@/lib/utils";
import {
  ABSENT_COLOR,
  TOOTH_HEIGHT,
  TOOTH_WIDTH,
  crownRect,
  crownTop,
  isUpperTooth,
  rootLine,
  rootPath,
  stateColor,
  surfacePaths,
  surfacesOf,
  type SurfaceSlot,
} from "./tooth-geometry";

type SurfacePaint = { color: string; opacity: number; sealed: boolean } | null;

/**
 * Una pieza dentaria. Dibuja el estado que resulta de combinar el estado
 * general del diente con todos los hallazgos vigentes, y deja cada cara
 * clicable para cargar uno nuevo.
 */
export function ToothSvg({
  toothNumber,
  state,
  findings,
  onSurfaceClick,
  onToothClick,
  selected = false,
  readOnly = false,
}: {
  toothNumber: number;
  state?: ToothStateDto;
  findings: ToothFindingDto[];
  onSurfaceClick?: (tooth: number, surface: ToothSurface) => void;
  onToothClick?: (tooth: number) => void;
  selected?: boolean;
  readOnly?: boolean;
}) {
  const upper = isUpperTooth(toothNumber);
  const paths = surfacePaths(upper);
  const slots = surfacesOf(toothNumber);
  const crown = crownRect(upper);
  const root = rootLine(upper);

  const active = useMemo(() => findings.filter((f) => f.state !== "anulado"), [findings]);

  const status = state?.status ?? "presente";
  const isMissing = status === "ausente" || status === "extraido";
  const toExtract =
    status === "a_extraer" || active.some((f) => f.finding === "extraccion" && isPending(f.state));

  // Una extraccion ya realizada deja la pieza ausente: sin esto el diente
  // seguia dibujandose como presente despues de sacarlo.
  const extracted =
    isMissing ||
    active.some((f) => f.finding === "ausente") ||
    active.some((f) => f.finding === "extraccion" && !isPending(f.state));

  /** Color de cada cara: gana el hallazgo mas reciente que la toque. */
  const paint = useMemo(() => {
    const result: Record<SurfaceSlot, SurfacePaint> = {
      top: null,
      bottom: null,
      left: null,
      right: null,
      center: null,
    };

    // Del mas viejo al mas nuevo, para que el ultimo pise al anterior: una
    // caries que despues se obtura tiene que quedar azul. Cuando comparten
    // fecha —diagnosticar y tratar en la misma consulta es lo habitual— hay
    // que desempatar por hora de carga.
    const ordered = [...active].sort(
      (a, b) => a.findingDate.localeCompare(b.findingDate) || a.createdAt.localeCompare(b.createdAt),
    );

    for (const finding of ordered) {
      if (!["caries", "restauracion", "sellador", "fractura"].includes(finding.finding)) continue;

      const surfaces = finding.surfaces?.length ? finding.surfaces : [slots.center];
      const pending = isPending(finding.state);

      for (const [slot, surface] of Object.entries(slots) as [SurfaceSlot, ToothSurface][]) {
        if (!surfaces.includes(surface)) continue;
        result[slot] = {
          color: stateColor(pending),
          opacity: finding.finding === "sellador" ? 0.45 : 1,
          sealed: finding.finding === "sellador",
        };
      }
    }

    return result;
  }, [active, slots]);

  const wholeTooth = useMemo(() => {
    const has = (name: string) => active.filter((f) => f.finding === name);
    return {
      crown: has("corona")[0] ?? null,
      endo: has("conducto")[0] ?? null,
      implant: has("implante")[0] ?? null,
      post: has("perno")[0] ?? null,
      bridge: [...has("puente"), ...has("protesis_fija")][0] ?? null,
      removable: has("protesis_removible")[0] ?? null,
    };
  }, [active]);

  const hasCrown = wholeTooth.crown !== null || status === "corona";
  const hasImplant = wholeTooth.implant !== null || status === "implante";

  const tooltip = [
    `Pieza ${toothNumber}`,
    state && status !== "presente" ? TOOTH_STATUS_LABEL[status] : null,
    state?.mobility ? `Movilidad ${state.mobility}` : null,
    ...active.map(
      (f) =>
        `${FINDING_LABEL[f.finding]}${
          f.surfaces?.length ? ` (${f.surfaces.map((s) => SURFACE_LABEL[s]).join(", ")})` : ""
        } — ${isPending(f.state) ? "pendiente" : "realizado"}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <svg
      viewBox={`0 0 ${TOOTH_WIDTH} ${TOOTH_HEIGHT}`}
      className={cn(
        "h-auto w-full overflow-visible",
        selected && "drop-shadow-[0_0_0_2px_var(--color-primary)]",
      )}
      role="img"
      aria-label={tooltip}
    >
      <title>{tooltip}</title>

      <g opacity={extracted ? 0.35 : 1}>
        {/* Raiz */}
        <path
          d={rootPath(upper)}
          className="fill-background stroke-muted-foreground/50"
          strokeWidth={1}
          onClick={readOnly ? undefined : () => onToothClick?.(toothNumber)}
          style={{ cursor: readOnly ? "default" : "pointer" }}
        />

        {hasImplant && (
          // Un implante se dibuja con las roscas sobre la raiz.
          <g stroke={stateColor(isPending(wholeTooth.implant?.state ?? "realizado"))} strokeWidth={1.6}>
            {[0, 1, 2, 3].map((i) => {
              const y = upper ? 4 + i * 3.2 : 42 + i * 3.2;
              return <line key={i} x1={15} y1={y} x2={29} y2={y} />;
            })}
          </g>
        )}

        {wholeTooth.endo && (
          <line
            x1={root.x1}
            y1={root.y1}
            x2={root.x2}
            y2={root.y2}
            stroke={stateColor(isPending(wholeTooth.endo.state))}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        )}

        {wholeTooth.post && (
          <rect
            x={19}
            y={upper ? 8 : 41}
            width={6}
            height={12}
            rx={1}
            fill={stateColor(isPending(wholeTooth.post.state))}
            opacity={0.8}
          />
        )}

        {/* Corona: las cinco caras */}
        {(Object.keys(paths) as SurfaceSlot[]).map((slot) => {
          const fill = paint[slot];
          return (
            <path
              key={slot}
              d={paths[slot]}
              fill={fill ? fill.color : "var(--color-card)"}
              fillOpacity={fill ? fill.opacity : 1}
              className="stroke-muted-foreground/60 transition-[fill-opacity] hover:fill-primary/20"
              strokeWidth={0.8}
              style={{ cursor: readOnly ? "default" : "pointer" }}
              onClick={readOnly ? undefined : () => onSurfaceClick?.(toothNumber, slots[slot])}
            >
              <title>{`${SURFACE_LABEL[slots[slot]]} — pieza ${toothNumber}`}</title>
            </path>
          );
        })}

        {/* Los selladores llevan un punto para distinguirlos de una obturacion */}
        {(Object.keys(paths) as SurfaceSlot[]).map((slot) =>
          paint[slot]?.sealed ? (
            <circle
              key={`sealed-${slot}`}
              cx={22}
              cy={crownTop(upper) + 18}
              r={2}
              fill={paint[slot]!.color}
            />
          ) : null,
        )}

        {hasCrown && (
          <rect
            x={crown.x - 1.5}
            y={crown.y - 1.5}
            width={crown.width + 3}
            height={crown.height + 3}
            rx={4}
            fill="none"
            stroke={stateColor(isPending(wholeTooth.crown?.state ?? "realizado"))}
            strokeWidth={2.4}
          />
        )}

        {(wholeTooth.bridge || wholeTooth.removable) && (
          <line
            x1={crown.x - 2}
            y1={upper ? crown.y + crown.height + 3 : crown.y - 3}
            x2={crown.x + crown.width + 2}
            y2={upper ? crown.y + crown.height + 3 : crown.y - 3}
            stroke={stateColor(isPending((wholeTooth.bridge ?? wholeTooth.removable)!.state))}
            strokeWidth={2.4}
            strokeDasharray={wholeTooth.removable && !wholeTooth.bridge ? "4 3" : undefined}
            strokeLinecap="round"
          />
        )}

        {(toExtract || extracted) && (
          <g
            stroke={extracted && !toExtract ? ABSENT_COLOR : stateColor(true)}
            strokeWidth={3}
            strokeLinecap="round"
          >
            <line x1={crown.x + 3} y1={crown.y + 3} x2={crown.x + crown.width - 3} y2={crown.y + crown.height - 3} />
            <line x1={crown.x + crown.width - 3} y1={crown.y + 3} x2={crown.x + 3} y2={crown.y + crown.height - 3} />
          </g>
        )}
      </g>

      {state?.mobility ? (
        <text
          x={TOOTH_WIDTH - 3}
          y={upper ? crown.y + 8 : crown.y + crown.height - 1}
          textAnchor="end"
          className="fill-amber-600 text-[9px] font-bold"
        >
          M{state.mobility}
        </text>
      ) : null}
    </svg>
  );
}
