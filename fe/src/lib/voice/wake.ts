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

  // Tiene que ser la palabra entera: "odontograma" no activa "odonto".
  const words = normalizeSpeech(text).split(" ").filter(Boolean);
  const wakeWords = wake.split(" ");
  const compactWake = wake.replace(/\s/g, "");

  for (let i = 0; i < words.length; i++) {
    if (words.slice(i, i + wakeWords.length).join(" ") === wake) {
      return { rest: words.slice(i + wakeWords.length).join(" ") };
    }
    // "o donto" suena igual que "odonto": se juntan dos o tres palabras seguidas.
    for (let n = 2; n <= 3 && i + n <= words.length; n++) {
      if (words.slice(i, i + n).join("") === compactWake) return { rest: words.slice(i + n).join(" ") };
    }
  }
  return null;
}
