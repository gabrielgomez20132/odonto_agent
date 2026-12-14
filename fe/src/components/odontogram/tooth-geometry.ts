import type { ToothFinding, ToothSurface } from "@odonto/be/contract";

/**
 * Geometria del diente en el odontograma.
 *
 * Cada pieza se dibuja como un cuadrado (la corona) dividido en cinco zonas
 * —cuatro trapecios y un centro— mas una raiz que sale hacia el borde exterior
 * del grafico. La raiz queda FUERA del cuadrado a proposito: asi no se pisa
 * con la cara vestibular, que es el trapecio de ese mismo lado.
 */

export const TOOTH_WIDTH = 44;
export const TOOTH_HEIGHT = 56;
const CROWN = 36;
const PAD = 4;
const INSET = 11;

export function crownTop(isUpper: boolean): number {
  return isUpper ? 16 : 4;
}

export function quadrantOf(tooth: number): number {
  return Math.floor(tooth / 10);
}

export function isUpperTooth(tooth: number): boolean {
  const q = quadrantOf(tooth);
  return q === 1 || q === 2 || q === 5 || q === 6;
}

/** Cuadrantes del lado derecho del paciente, que se dibujan a la izquierda. */
export function isPatientRight(tooth: number): boolean {
  const q = quadrantOf(tooth);
  return q === 1 || q === 4 || q === 5 || q === 8;
}

export function isAnterior(tooth: number): boolean {
  return tooth % 10 <= 3;
}

export function isPrimaryTooth(tooth: number): boolean {
  return quadrantOf(tooth) >= 5;
}

export type SurfaceSlot = "top" | "bottom" | "left" | "right" | "center";

/**
 * Que cara anatomica corresponde a cada zona del dibujo.
 * Los bordes exteriores del grafico son vestibulares y los interiores —los que
 * miran a la otra arcada— palatinos o linguales. Mesial es siempre el lado que
 * apunta a la linea media, que en el grafico es el centro.
 */
export function surfacesOf(tooth: number): Record<SurfaceSlot, ToothSurface> {
  const upper = isUpperTooth(tooth);
  const mesialOnRight = isPatientRight(tooth);

  return {
    top: upper ? "vestibular" : "lingual",
    bottom: upper ? "palatina" : "vestibular",
    left: mesialOnRight ? "distal" : "mesial",
    right: mesialOnRight ? "mesial" : "distal",
    center: isAnterior(tooth) ? "incisal" : "oclusal",
  };
}

/** Poligonos de cada zona, en coordenadas del viewBox de la pieza. */
export function surfacePaths(isUpper: boolean): Record<SurfaceSlot, string> {
  const y = crownTop(isUpper);
  const x = PAD;
  const x2 = x + CROWN;
  const y2 = y + CROWN;
  const xi = x + INSET;
  const xi2 = x2 - INSET;
  const yi = y + INSET;
  const yi2 = y2 - INSET;

  return {
    top: `M${x},${y} L${x2},${y} L${xi2},${yi} L${xi},${yi} Z`,
    bottom: `M${x},${y2} L${x2},${y2} L${xi2},${yi2} L${xi},${yi2} Z`,
    left: `M${x},${y} L${x},${y2} L${xi},${yi2} L${xi},${yi} Z`,
    right: `M${x2},${y} L${x2},${y2} L${xi2},${yi2} L${xi2},${yi} Z`,
    center: `M${xi},${yi} L${xi2},${yi} L${xi2},${yi2} L${xi},${yi2} Z`,
  };
}

export function crownRect(isUpper: boolean) {
  return { x: PAD, y: crownTop(isUpper), width: CROWN, height: CROWN };
}

/** Silueta de la raiz, hacia arriba en la arcada superior y hacia abajo en la inferior. */
export function rootPath(isUpper: boolean): string {
  return isUpper ? "M14,1 L30,1 L36,16 L8,16 Z" : "M8,40 L36,40 L30,55 L14,55 Z";
}

export function rootLine(isUpper: boolean): { x1: number; y1: number; x2: number; y2: number } {
  return isUpper ? { x1: 22, y1: 3, x2: 22, y2: 16 } : { x1: 22, y1: 40, x2: 22, y2: 53 };
}

/* ------------------------------------------------------------------ */
/* Paleta                                                              */
/* ------------------------------------------------------------------ */

/**
 * Convencion argentina: rojo lo que falta hacer, azul lo ya hecho.
 * Los tonos estan elegidos para leerse igual sobre fondo claro y oscuro.
 */
export const PENDING_COLOR = "#dc2626";
export const DONE_COLOR = "#2563eb";
export const ABSENT_COLOR = "#94a3b8";

export function stateColor(pending: boolean): string {
  return pending ? PENDING_COLOR : DONE_COLOR;
}

/** Hallazgos que se dibujan sobre la pieza entera y no sobre una cara. */
export const WHOLE_TOOTH_FINDINGS: ToothFinding[] = [
  "corona",
  "extraccion",
  "conducto",
  "implante",
  "protesis_fija",
  "protesis_removible",
  "puente",
  "perno",
  "movilidad",
  "ausente",
  "diastema",
  "recesion",
  "otro",
];

/** Piezas permanentes en el orden en que se dibujan. */
export const UPPER_PERMANENT = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER_PERMANENT = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

/** Piezas temporarias, para odontopediatria. */
export const UPPER_PRIMARY = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
export const LOWER_PRIMARY = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];

export const PERMANENT_TEETH = [...UPPER_PERMANENT, ...LOWER_PERMANENT];
