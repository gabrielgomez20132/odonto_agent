import type { ToothFinding } from "../../contract";

/**
 * Que se dibuja en el odontograma cuando se presupuesta una practica sobre una
 * pieza. Es una heuristica sobre el nombre y la categoria de la practica: si no
 * reconoce ninguna, no inventa nada y no marca el diente, porque una marca
 * equivocada en una historia clinica es peor que ninguna marca.
 */
export function findingForPractice(name: string, category: string): ToothFinding | null {
  const text = `${category} ${name}`.toLowerCase();

  const rules: [RegExp, ToothFinding][] = [
    [/sellador/, "sellador"],
    [/conducto|endodon/, "conducto"],
    [/implante/, "implante"],
    [/perno/, "perno"],
    [/corona/, "corona"],
    [/puente/, "puente"],
    [/protesis\s+removible|removible/, "protesis_removible"],
    [/protesis/, "protesis_fija"],
    [/extraccion|exodoncia/, "extraccion"],
    [/obturacion|restaurac|operatoria/, "restauracion"],
  ];

  for (const [pattern, finding] of rules) {
    if (pattern.test(text)) return finding;
  }

  return null;
}
