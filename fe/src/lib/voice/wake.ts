/** Minuscula, sin tildes y sin puntuacion: "¡Hola, Odontó!" -> "hola odonto". */
export function normalizeSpeech(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Busca la palabra de activacion en lo que se escucho. Devuelve lo que viene
 * despues (el comando pegado a la palabra, "odonto extraccion pieza 18"), o
 * null si no la dijeron. El resto del audio se descarta: una charla de fondo
 * nunca llega al servidor.
 */
export function matchWake(text: string, wakeWord: string): { rest: string } | null {
  const wake = normalizeSpeech(wakeWord);
  if (!wake) return null;

  const heard = normalizeSpeech(text);
  const index = heard.indexOf(wake);
  if (index >= 0) return { rest: heard.slice(index + wake.length).trim() };

  // "o donto" suena igual que "odonto": se compara tambien sin espacios.
  const compact = (s: string) => s.replace(/\s/g, "");
  if (compact(heard).includes(compact(wake))) return { rest: "" };

  return null;
}
