"use client";

import type { ToothFindingDto, ToothStateDto, ToothSurface } from "@odonto/be/contract";
import { cn } from "@/lib/utils";
import { ToothSvg } from "./tooth-svg";
import {
  LOWER_PERMANENT,
  LOWER_PRIMARY,
  UPPER_PERMANENT,
  UPPER_PRIMARY,
} from "./tooth-geometry";

/**
 * Las 32 piezas permanentes en dos arcadas, con la denticion temporaria
 * opcional para odontopediatria. El corte del medio marca la linea media.
 */
export function OdontogramChart({
  teeth,
  findings,
  showPrimary = false,
  selectedTooth,
  highlightTeeth,
  onSurfaceClick,
  onToothClick,
  readOnly = false,
}: {
  teeth: Map<number, ToothStateDto>;
  findings: Map<number, ToothFindingDto[]>;
  showPrimary?: boolean;
  selectedTooth?: number | null;
  /** Varias piezas resaltadas a la vez (la pantalla del consultorio). */
  highlightTeeth?: number[];
  onSurfaceClick?: (tooth: number, surface: ToothSurface) => void;
  onToothClick?: (tooth: number) => void;
  readOnly?: boolean;
}) {
  const row = (numbers: number[], label: string, numbersOnTop: boolean) => (
    <div className="flex items-start justify-center gap-0.5" aria-label={label}>
      {numbers.map((tooth, index) => (
        <div
          key={tooth}
          className={cn(
            "flex w-[clamp(1.6rem,3.4vw,2.9rem)] shrink-0 flex-col items-center",
            // Separacion en la linea media
            index === numbers.length / 2 && "ml-3",
          )}
        >
          {numbersOnTop && <ToothNumber tooth={tooth} selected={selectedTooth === tooth || (highlightTeeth?.includes(tooth) ?? false)} />}
          <ToothSvg
            toothNumber={tooth}
            state={teeth.get(tooth)}
            findings={findings.get(tooth) ?? []}
            selected={selectedTooth === tooth || (highlightTeeth?.includes(tooth) ?? false)}
            onSurfaceClick={onSurfaceClick}
            onToothClick={onToothClick}
            readOnly={readOnly}
          />
          {!numbersOnTop && <ToothNumber tooth={tooth} selected={selectedTooth === tooth || (highlightTeeth?.includes(tooth) ?? false)} />}
        </div>
      ))}
    </div>
  );

  return (
    <div className="overflow-x-auto">
      <div className="mx-auto grid min-w-[42rem] gap-1 py-2">
        {showPrimary && row(UPPER_PRIMARY, "Arcada superior temporaria", true)}
        {row(UPPER_PERMANENT, "Arcada superior", !showPrimary)}

        <div className="bg-border my-1 h-px w-full" aria-hidden />

        {row(LOWER_PERMANENT, "Arcada inferior", showPrimary)}
        {showPrimary && row(LOWER_PRIMARY, "Arcada inferior temporaria", false)}
      </div>
    </div>
  );
}

function ToothNumber({ tooth, selected }: { tooth: number; selected: boolean }) {
  return (
    <span
      className={cn(
        "text-muted-foreground py-0.5 text-[10px] leading-none font-medium tabular-nums",
        selected && "text-primary font-bold",
      )}
    >
      {tooth}
    </span>
  );
}
