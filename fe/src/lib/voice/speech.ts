/**
 * Voz de respuesta del asistente (sintesis del navegador). Es opcional: si el
 * navegador no tiene voces, el asistente sigue funcionando por pantalla.
 */

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "es-AR") ??
    voices.find((v) => v.lang === "es-419" || v.lang === "es-MX" || v.lang === "es-US") ??
    voices.find((v) => v.lang.startsWith("es")) ??
    null
  );
}

/** Lee un texto y resuelve cuando termina (o enseguida si no hay sintesis). */
export function speak(text: string): Promise<void> {
  if (!speechSupported() || !text.trim()) return Promise.resolve();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "es-AR";
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 1;

    // Algunos navegadores no disparan `end` si la pestana pierde el foco.
    const safety = window.setTimeout(resolve, Math.min(30_000, 2000 + text.length * 90));
    const done = () => {
      window.clearTimeout(safety);
      resolve();
    };
    utterance.onend = done;
    utterance.onerror = done;
    window.speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}
