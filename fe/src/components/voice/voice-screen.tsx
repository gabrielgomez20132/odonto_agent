"use client";

import { useEffect, useState } from "react";
import { Expand, Wifi, WifiOff } from "lucide-react";
import type { VoiceScene } from "@odonto/be/contract";
import { SceneView } from "./scene-view";
import { VoiceDock } from "./voice-dock";

/**
 * La pantalla del consultorio: muestra lo que pasa en la sesion de voz,
 * venga de donde venga (el micro de esta misma PC o el de otro dispositivo).
 */
export function VoiceScreen({
  initialScene,
  clinicName,
  locationName,
}: {
  initialScene: VoiceScene;
  clinicName: string;
  locationName: string | null;
}) {
  const [scene, setScene] = useState(initialScene);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: number | null = null;
    let closed = false;

    function connect() {
      source = new EventSource("/api/pantalla/stream");
      source.onopen = () => setConnected(true);
      source.onmessage = (event) => {
        try {
          setScene(JSON.parse(event.data) as VoiceScene);
        } catch {
          // un evento mal formado no tiene que apagar la pantalla
        }
      };
      source.onerror = () => {
        setConnected(false);
        source?.close();
        if (!closed) retry = window.setTimeout(connect, 2000);
      };
    }

    connect();
    return () => {
      closed = true;
      if (retry) window.clearTimeout(retry);
      source?.close();
    };
  }, []);

  return (
    <>
      <SceneView scene={scene} clinicName={clinicName} locationName={locationName} />

      <div className="fixed bottom-4 left-4 z-40 flex items-center gap-2 text-xs text-slate-400 print:hidden">
        {connected ? <Wifi className="size-4 text-emerald-400" /> : <WifiOff className="size-4 text-red-400" />}
        <span>{connected ? "Conectada" : "Reconectando…"}</span>
        <button
          type="button"
          onClick={() => void document.documentElement.requestFullscreen?.()}
          className="ml-2 flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 hover:bg-slate-800"
        >
          <Expand className="size-3.5" /> Pantalla completa
        </button>
      </div>

      {/* La TV puede tener su propio micrófono o solo mostrar lo que dicen en otra PC. */}
      <VoiceDock onScene={setScene} showScreenLink={false} />
    </>
  );
}
