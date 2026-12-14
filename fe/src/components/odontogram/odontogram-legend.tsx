import { DONE_COLOR, PENDING_COLOR } from "./tooth-geometry";

/**
 * La convencion de color es lo primero que hay que entender para leer el
 * grafico, asi que va escrita al lado y no escondida en un tooltip.
 */
export function OdontogramLegend() {
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm" style={{ backgroundColor: PENDING_COLOR }} />
        Pendiente de realizar
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm" style={{ backgroundColor: DONE_COLOR }} />
        Ya realizado
      </span>

      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4">
          <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke={DONE_COLOR} strokeWidth="2.2" />
        </svg>
        Corona
      </span>
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4">
          <line x1="8" y1="2" x2="8" y2="14" stroke={DONE_COLOR} strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        Conducto
      </span>
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4">
          <g stroke={DONE_COLOR} strokeWidth="1.6">
            <line x1="4" y1="4" x2="12" y2="4" />
            <line x1="4" y1="7" x2="12" y2="7" />
            <line x1="4" y1="10" x2="12" y2="10" />
          </g>
        </svg>
        Implante
      </span>
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4">
          <g stroke={PENDING_COLOR} strokeWidth="2.4" strokeLinecap="round">
            <line x1="3" y1="3" x2="13" y2="13" />
            <line x1="13" y1="3" x2="3" y2="13" />
          </g>
        </svg>
        Extraccion
      </span>
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 16 16" className="size-4">
          <rect x="2" y="2" width="12" height="12" rx="2" fill={DONE_COLOR} fillOpacity="0.45" />
          <circle cx="8" cy="8" r="2" fill={DONE_COLOR} />
        </svg>
        Sellador
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-amber-600 font-bold">M1-3</span>
        Movilidad
      </span>
    </div>
  );
}
