import { Injectable } from "@nestjs/common";
import type { VoiceScene } from "../../contract";

export function emptyScene(): VoiceScene {
  return {
    status: "idle",
    view: "inicio",
    heard: null,
    message: null,
    patient: null,
    odontogram: null,
    highlight: [],
    step: null,
    plan: null,
    radiography: null,
    education: null,
    consent: null,
    whatsapp: null,
    agenda: null,
    attending: null,
    location: null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Lo que muestra la pantalla del consultorio, por clinica. Vive en memoria:
 * es un estado de pantalla, no un dato clinico (todo lo que importa ya quedo
 * guardado en la base). Con mas de una instancia de la API habria que pasarlo
 * a Redis; con una sola alcanza.
 */
/**
 * Cada sede tiene su propia pantalla: lo que se dicta en la Sede Centro no
 * aparece en la TV de la Sede Norte.
 */
export function screenKey(clinicId: string, locationId: string | null | undefined): string {
  return `${clinicId}:${locationId ?? "general"}`;
}

@Injectable()
export class VoiceBus {
  private readonly scenes = new Map<string, VoiceScene>();
  private readonly listeners = new Map<string, Set<(scene: VoiceScene) => void>>();

  get(clinicId: string): VoiceScene {
    return this.scenes.get(clinicId) ?? emptyScene();
  }

  /** Reemplaza la escena entera. */
  set(clinicId: string, scene: VoiceScene): VoiceScene {
    const next = { ...scene, updatedAt: new Date().toISOString() };
    this.scenes.set(clinicId, next);
    this.listeners.get(clinicId)?.forEach((listener) => listener(next));
    return next;
  }

  /** Cambia solo algunos campos, por ejemplo "escuchando". */
  patch(clinicId: string, patch: Partial<VoiceScene>): VoiceScene {
    return this.set(clinicId, { ...this.get(clinicId), ...patch });
  }

  /** Pantallas de una clinica (todas sus sedes), por ejemplo para avisar una firma. */
  keysOf(clinicId: string): string[] {
    return [...this.scenes.keys()].filter((key) => key.startsWith(`${clinicId}:`));
  }

  subscribe(clinicId: string, listener: (scene: VoiceScene) => void): () => void {
    const set = this.listeners.get(clinicId) ?? new Set();
    set.add(listener);
    this.listeners.set(clinicId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(clinicId);
    };
  }
}
