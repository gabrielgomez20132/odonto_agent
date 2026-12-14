/**
 * Numeracion FDI (ISO 3950). El primer digito es el cuadrante y el segundo la
 * pieza contando desde la linea media.
 *
 *      18 17 16 15 14 13 12 11 | 21 22 23 24 25 26 27 28
 *      48 47 46 45 44 43 42 41 | 31 32 33 34 35 36 37 38
 */

export const UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11] as const;
export const UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28] as const;
export const LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38] as const;
export const LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41] as const;

/** Las 32 piezas permanentes, en el orden en que se dibuja el odontograma. */
export const PERMANENT_UPPER: number[] = [...UPPER_RIGHT, ...UPPER_LEFT];
export const PERMANENT_LOWER: number[] = [...LOWER_RIGHT, ...LOWER_LEFT];
export const PERMANENT_TEETH: number[] = [...PERMANENT_UPPER, ...PERMANENT_LOWER];

/** Las 20 piezas temporarias (denticion primaria). */
export const PRIMARY_UPPER: number[] = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
export const PRIMARY_LOWER: number[] = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
export const PRIMARY_TEETH: number[] = [...PRIMARY_UPPER, ...PRIMARY_LOWER];

export type Quadrant = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export function quadrantOf(tooth: number): Quadrant {
  return Math.floor(tooth / 10) as Quadrant;
}

export function isUpper(tooth: number): boolean {
  const q = quadrantOf(tooth);
  return q === 1 || q === 2 || q === 5 || q === 6;
}

export function isPrimary(tooth: number): boolean {
  return quadrantOf(tooth) >= 5;
}

/** Los anteriores (incisivos y caninos) tienen cara incisal en vez de oclusal. */
export function isAnterior(tooth: number): boolean {
  const position = tooth % 10;
  return position <= 3;
}

/** Nombre clinico de la pieza. */
export function toothName(tooth: number): string {
  const position = tooth % 10;
  const primary = isPrimary(tooth);
  const upper = isUpper(tooth);
  const arch = upper ? "superior" : "inferior";
  const side = [1, 4, 5, 8].includes(quadrantOf(tooth)) ? "derecho" : "izquierdo";

  const permanentNames: Record<number, string> = {
    1: "Incisivo central",
    2: "Incisivo lateral",
    3: "Canino",
    4: "Primer premolar",
    5: "Segundo premolar",
    6: "Primer molar",
    7: "Segundo molar",
    8: "Tercer molar",
  };
  const primaryNames: Record<number, string> = {
    1: "Incisivo central temporario",
    2: "Incisivo lateral temporario",
    3: "Canino temporario",
    4: "Primer molar temporario",
    5: "Segundo molar temporario",
  };

  const base = primary ? primaryNames[position] : permanentNames[position];
  return base ? `${base} ${arch} ${side}` : `Pieza ${tooth}`;
}

/** Caras validas para dibujar sobre la pieza. */
export function surfacesOf(tooth: number): string[] {
  const upper = isUpper(tooth);
  const occlusal = isAnterior(tooth) ? "incisal" : "oclusal";
  const palatal = upper ? "palatina" : "lingual";
  return [occlusal, "mesial", "distal", "vestibular", palatal];
}
