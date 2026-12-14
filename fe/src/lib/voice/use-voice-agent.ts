"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { VoiceCommand, VoiceResult, VoiceScene, VoiceStatus } from "@odonto/be/contract";
import { speak, stopSpeaking } from "./speech";
import { matchWake, normalizeSpeech } from "./wake";

export type VoiceSettings = {
  /** Con la palabra de activacion el micro queda escuchando; sin ella, solo se habla al tocar el boton. */
  wakeEnabled: boolean;
  wakeWord: string;
  /** Guardar sin pedir "si". Por defecto se confirma antes de escribir en la historia clinica. */
  autoConfirm: boolean;
  speakReplies: boolean;
  /**
   * Conversacion continua: despues de la palabra se siguen dando ordenes sin
   * repetirla, hasta un rato sin hablar o hasta decir "listo".
   */
  conversation: boolean;
};

export const DEFAULT_SETTINGS: VoiceSettings = {
  wakeEnabled: true,
  wakeWord: "odonto",
  autoConfirm: false,
  speakReplies: true,
  conversation: true,
};

const STORAGE_KEY = "odonto.voz";

export function loadSettings(): VoiceSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<VoiceSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: VoiceSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Sin almacenamiento (modo privado): la configuracion vale solo para esta sesion.
  }
}

/* --- Tipos minimos del reconocimiento de voz del navegador --------------- */

type RecognitionAlternative = { transcript: string };
type RecognitionResult = { isFinal: boolean; 0: RecognitionAlternative };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** El soporte del navegador no cambia mientras la pagina esta abierta. */
const subscribeNever = () => () => undefined;

/** Cuanto espera un comando despues de la palabra de activacion. */
const ARMED_MS = 9000;
/** Despues de pedir confirmacion, un "si" suelto vale sin repetir la palabra. */
const CONFIRM_MS = 14000;
/** Conversacion continua: se cierra sola tras este rato sin ordenes. */
export const SESSION_MS = 60000;
/** Cuanto queda a la vista "Guardado" o el error antes de volver a escuchar. */
const SETTLE_MS = 2500;

/** Frases cortas que cierran la conversacion. */
const CLOSING = /^(listo|gracias|chau|terminamos|termine|eso es todo|nada mas|basta|cerrar|apagate)( odonto| gracias)?$/;

function isClosing(text: string): boolean {
  return CLOSING.test(normalizeSpeech(text));
}

/**
 * El microfono a veces levanta la voz del propio asistente ("...¿Confirmás?")
 * y la devuelve pegada a la respuesta del usuario. Se sacan esas palabras:
 * "cargo extraccion en la pieza 18 confirmas si" queda en "si".
 */
export function withoutEcho(heard: string, spoken: string): string | null {
  const words = normalizeSpeech(heard).split(" ").filter(Boolean);
  const said = normalizeSpeech(spoken).split(" ").filter(Boolean);
  if (said.length === 0 || words.length < 3) return heard;

  // Cuantas palabras del principio repiten un tramo seguido de lo que dijo el asistente.
  let echoed = 0;
  for (let start = 0; start < said.length; start++) {
    let k = 0;
    while (k < words.length && start + k < said.length && words[k] === said[start + k]) k++;
    echoed = Math.max(echoed, k);
  }

  if (echoed === words.length) return null; // todo era eco
  if (echoed < 4) return heard; // coincidencia casual: es lo que dijo el usuario
  return words.slice(echoed).join(" ");
}

async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; data: T | null }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as T | null;
  return { ok: response.ok, data };
}

export function useVoiceAgent({
  settings,
  patientId,
  onScene,
}: {
  settings: VoiceSettings;
  /** Paciente de la pantalla en la que esta el usuario, si hay uno. */
  patientId?: string | null;
  /** Cada cambio de lo que hay que mostrar (la TV y el widget lo dibujan). */
  onScene?: (scene: VoiceScene) => void;
}) {
  // En el servidor se asume que si hay micro: evita un salto al hidratar en Chrome.
  const supported = useSyncExternalStore(
    subscribeNever,
    () => recognitionCtor() !== null,
    () => true,
  );
  const [listening, setListening] = useState(false);
  const [armed, setArmed] = useState(false);
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [heard, setHeard] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<Recognition | null>(null);
  const wantRunning = useRef(false);
  const armedRef = useRef(false);
  const armTimer = useRef<number | null>(null);
  const busyRef = useRef(false);
  const speakingRef = useRef(false);
  const oneShotRef = useRef(false);
  const lastInterimPost = useRef(0);
  const settleTimer = useRef<number | null>(null);
  /** Hasta cuando sigue abierta la conversacion (0: cerrada). */
  const sessionUntil = useRef(0);
  /** Lo ultimo que dijo el asistente, para reconocer su eco. */
  const lastSpoken = useRef("");
  const lastSpokenAt = useRef(0);
  /** Lo que se dijo mientras se procesaba el comando anterior (no se pierde). */
  const queued = useRef<string | null>(null);

  const pendingRef = useRef<VoiceCommand | null>(null);
  const optionsRef = useRef<VoiceCommand[] | null>(null);
  const patientRef = useRef<string | null>(patientId ?? null);

  const settingsRef = useRef(settings);
  const onSceneRef = useRef(onScene);
  useEffect(() => {
    settingsRef.current = settings;
    onSceneRef.current = onScene;
  }, [settings, onScene]);

  // Si el usuario navega a la ficha de otro paciente, el contexto lo sigue.
  useEffect(() => {
    if (patientId) patientRef.current = patientId;
  }, [patientId]);

  /* --- Estado hacia la TV ------------------------------------------------ */

  const postStatus = useCallback((body: { status: "idle" | "listening" | "processing"; heard?: string | null; highlight?: number[]; step?: number | null }) => {
    void postJson("/api/voz/estado", body).catch(() => undefined);
  }, []);

  /* --- Activacion ---------------------------------------------------------- */

  const disarm = useCallback(() => {
    if (armTimer.current) window.clearTimeout(armTimer.current);
    armTimer.current = null;
    armedRef.current = false;
    setArmed(false);
  }, []);

  const arm = useCallback(
    (ms: number, { quiet = false }: { quiet?: boolean } = {}) => {
      if (armTimer.current) window.clearTimeout(armTimer.current);
      armedRef.current = true;
      setArmed(true);
      if (!quiet) {
        setStatus("listening");
        postStatus({ status: "listening", heard: null });
      }
      armTimer.current = window.setTimeout(() => {
        armedRef.current = false;
        sessionUntil.current = 0;
        setArmed(false);
        setStatus("idle");
        postStatus({ status: "idle", heard: null });
        if (oneShotRef.current) stopRecognition();
      }, ms);
    },
    [postStatus],
  );

  /** Abre (o estira) la conversacion continua, o la ventana corta si esta apagada. */
  const openSession = useCallback(
    (options?: { quiet?: boolean }) => {
      if (settingsRef.current.conversation) {
        sessionUntil.current = Date.now() + SESSION_MS;
        arm(SESSION_MS, options);
      } else {
        arm(ARMED_MS, options);
      }
    },
    [arm],
  );

  /** "Guardado" o el error quedan un momento y despues vuelve a escuchando o en espera. */
  const settle = useCallback(() => {
    if (settleTimer.current) window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      if (busyRef.current) return;
      const next = armedRef.current ? "listening" : "idle";
      setStatus(next);
      postStatus({ status: next });
    }, SETTLE_MS);
  }, [postStatus]);

  /* --- Hablar -------------------------------------------------------------- */

  const say = useCallback(async (text: string) => {
    if (!settingsRef.current.speakReplies) return;
    lastSpoken.current = text;
    lastSpokenAt.current = Date.now();
    speakingRef.current = true;
    try {
      await speak(text);
    } catch {
      // Si la voz del navegador falla, el comando ya se hizo: se sigue por pantalla.
    } finally {
      // El micro se hace eco de la propia voz: se ignora un instante mas.
      window.setTimeout(() => {
        speakingRef.current = false;
      }, 700);
    }
  }, []);

  const send = useCallback(
    async (text: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      // Si venia de una conversacion abierta, lo que no sea un comando se descarta en silencio.
      const inSession = sessionUntil.current > Date.now();
      if (armTimer.current) window.clearTimeout(armTimer.current);
      armedRef.current = false;
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
      setError(null);
      setHeard(text);
      setStatus("processing");
      // "Procesando" en la TV lo marca el servidor al recibir el comando.
      let rearm: "session" | "confirm" | "resume" | null = null;

      try {
        const { ok, data } = await postJson<VoiceResult & { message?: string }>("/api/voz/comando", {
          text,
          patientId: patientRef.current,
          pending: pendingRef.current,
          options: optionsRef.current,
          autoConfirm: settingsRef.current.autoConfirm,
        });

        if (!ok || !data) {
          const message = (data as { message?: string } | null)?.message ?? "No pude hacer eso.";
          setError(message);
          setStatus("error");
          postStatus({ status: "idle" });
          if (inSession) rearm = "resume";
          return;
        }

        // Charla de fondo con la conversacion abierta: se muestra lo que se
        // entendio pero no se contesta en voz alta ni se estira la conversacion.
        if (data.outcome === "ignored" && inSession && !data.pending) {
          setReply(data.reply);
          setStatus("listening");
          onSceneRef.current?.(data.scene);
          rearm = "resume";
          return;
        }

        pendingRef.current = data.pending;
        optionsRef.current = data.options?.map((o) => o.command) ?? null;
        patientRef.current = data.patientId;

        setReply(data.reply);
        setStatus(data.scene.status);
        onSceneRef.current?.(data.scene);

        await say(data.reply);

        // Lectura pieza por pieza o paso por paso, resaltando en la TV lo que se lee.
        for (const line of data.speak) {
          const highlight = line.tooth ? [line.tooth] : [];
          const step = line.step ?? null;
          onSceneRef.current?.({ ...data.scene, highlight, step });
          postStatus({ status: "idle", highlight, step });
          if (settingsRef.current.speakReplies) await say(line.text);
          else await new Promise((resolve) => window.setTimeout(resolve, line.step !== undefined ? 3500 : 1500));
        }
        if (data.speak.length > 0) {
          onSceneRef.current?.({ ...data.scene, highlight: [], step: null });
          postStatus({ status: "idle", highlight: [], step: null });
        }

        // Si quedo esperando un si o un numero, no hace falta repetir la palabra.
        if (data.outcome === "confirm" || data.outcome === "clarify") rearm = "confirm";
        else if (settingsRef.current.conversation) rearm = "session";
      } catch {
        setError("No pude comunicarme con el servidor.");
        setStatus("error");
        postStatus({ status: "idle" });
        if (inSession) rearm = "resume";
      } finally {
        busyRef.current = false;
        if (rearm === "confirm") {
          if (settingsRef.current.conversation) openSession({ quiet: true });
          else arm(CONFIRM_MS, { quiet: true });
        } else if (rearm === "session") {
          openSession({ quiet: true });
        } else if (rearm === "resume") {
          const left = sessionUntil.current - Date.now();
          if (left > 1000) arm(left, { quiet: true });
        }
        settle();
        if (oneShotRef.current && !armedRef.current) stopRecognition();
        // Si mientras tanto dijeron algo (un "si" rapido), se atiende ahora.
        const next = queued.current;
        queued.current = null;
        if (next) window.setTimeout(() => handleFinalRef.current(next), 0);
      }
    },
    [arm, openSession, postStatus, say, settle],
  );

  /** Cierra la conversacion continua ("listo", "gracias"). */
  const endSession = useCallback(() => {
    sessionUntil.current = 0;
    disarm();
    setHeard(null);
    setReply("Listo. Decí la palabra cuando me necesites.");
    setStatus("idle");
    postStatus({ status: "idle", heard: null });
    if (oneShotRef.current) stopRecognition();
  }, [disarm, postStatus]);

  const handleFinal = useCallback(
    (raw: string) => {
      let text = raw.trim();
      if (!text || speakingRef.current) return;

      // El eco de lo ultimo que dijo el asistente llega hasta unos segundos despues.
      if (Date.now() - lastSpokenAt.current < 8000) {
        const clean = withoutEcho(text, lastSpoken.current);
        if (!clean) return;
        text = clean;
      }

      // Ocupado con el comando anterior: se guarda y se atiende al terminar.
      if (busyRef.current) {
        queued.current = text;
        return;
      }

      if (armedRef.current) {
        // "odonto, ..." dentro de la conversacion: se saca la palabra.
        const wake = matchWake(text, settingsRef.current.wakeWord);
        const command = wake ? wake.rest : text;
        if (!command) return;
        if (!pendingRef.current && !optionsRef.current && isClosing(command)) {
          endSession();
          return;
        }
        void send(command);
        return;
      }

      if (!settingsRef.current.wakeEnabled) return;

      const wake = matchWake(text, settingsRef.current.wakeWord);
      if (!wake) return; // charla de fondo: se descarta, no sale del navegador

      if (wake.rest.length >= 3) {
        // Se marca la conversacion abierta antes de mandar, asi el primer
        // comando ya cuenta como parte de ella.
        if (settingsRef.current.conversation) sessionUntil.current = Date.now() + SESSION_MS;
        void send(wake.rest);
      } else {
        openSession();
      }
    },
    [endSession, openSession, send],
  );
  const handleFinalRef = useRef(handleFinal);
  useEffect(() => {
    handleFinalRef.current = handleFinal;
  }, [handleFinal]);

  /* --- Reconocimiento -------------------------------------------------------- */

  function stopRecognition() {
    wantRunning.current = false;
    oneShotRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // ya estaba detenido
    }
    setListening(false);
  }

  const startRecognition = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return false;
    if (recognitionRef.current && wantRunning.current) return true;

    const recognition = new Ctor();
    recognition.lang = "es-AR";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        if (result.isFinal) handleFinal(result[0].transcript);
        else interim += result[0].transcript;
      }

      // Solo se muestra (y se manda a la TV) lo que se dice despues de activar.
      if (interim && armedRef.current && !speakingRef.current) {
        setHeard(interim);
        const now = Date.now();
        if (now - lastInterimPost.current > 500) {
          lastInterimPost.current = now;
          postStatus({ status: "listening", heard: interim });
        }
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantRunning.current = false;
        setError("El navegador no tiene permiso para usar el micrófono. Habilitalo en el candado de la barra de direcciones.");
      } else if (event.error === "audio-capture") {
        wantRunning.current = false;
        setError("No encuentro un micrófono conectado.");
      }
    };

    // Chrome corta el reconocimiento continuo cada tanto: se reabre solo.
    recognition.onend = () => {
      if (wantRunning.current) {
        window.setTimeout(() => {
          try {
            if (wantRunning.current) recognition.start();
          } catch {
            // ya arrancado
          }
        }, 250);
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    wantRunning.current = true;
    try {
      recognition.start();
    } catch {
      // ya arrancado
    }
    setListening(true);
    return true;
  }, [handleFinal, postStatus]);

  /** Prender o apagar el micro. Con palabra de activacion queda escuchando; sin ella habla una vez. */
  const toggle = useCallback(() => {
    setError(null);

    if (wantRunning.current) {
      stopRecognition();
      sessionUntil.current = 0;
      disarm();
      stopSpeaking();
      setStatus("idle");
      postStatus({ status: "idle", heard: null });
      return;
    }

    if (!startRecognition()) return;
    if (!settingsRef.current.wakeEnabled) {
      // Sin palabra: tocar el boton abre la conversacion directamente.
      oneShotRef.current = true;
      openSession();
    }
  }, [disarm, openSession, postStatus, startRecognition]);

  /** Comando escrito: sirve para probar sin microfono. */
  const submitText = useCallback((text: string) => void send(text), [send]);

  useEffect(
    () => () => {
      wantRunning.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // nada que cerrar
      }
      stopSpeaking();
      if (armTimer.current) window.clearTimeout(armTimer.current);
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
    },
    [],
  );

  return { supported, listening, armed, status, heard, reply, error, toggle, submitText, endSession };
}
