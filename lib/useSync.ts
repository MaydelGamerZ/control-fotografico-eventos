"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { errMsg } from "./supabase";

export type Pending = { value: boolean; status: "saving" | "error"; msg?: string };

/**
 * Cola de guardado por clave (p. ej. "s:<alumna>:<pose>").
 * - La interfaz muestra el valor deseado de inmediato (estado "guardando").
 * - Las escrituras de una misma clave se serializan y solo la última cuenta (el servidor recibe valores absolutos,
 *   por lo que reintentar nunca duplica ni invierte un cambio).
 * - Solo cuando el servidor confirma se llama a onOk y se quita el estado pendiente; si falla queda en "error" y se puede reintentar.
 */
export function useSync() {
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const latest = useRef<Record<string, boolean>>({});
  const chains = useRef<Record<string, Promise<void>>>({});
  const jobs = useRef<Record<string, { fn: (v: boolean) => Promise<void>; onOk: () => void }>>({});

  const run = useCallback((key: string, value: boolean) => {
    latest.current[key] = value;
    setPending((p) => ({ ...p, [key]: { value, status: "saving" } }));
    const prev = chains.current[key] ?? Promise.resolve();
    chains.current[key] = prev.then(async () => {
      if (latest.current[key] !== value) return; // ya hay un valor más reciente
      try {
        await jobs.current[key].fn(value);
      } catch (e) {
        if (latest.current[key] === value) setPending((p) => ({ ...p, [key]: { value, status: "error", msg: errMsg(e) } }));
        return;
      }
      if (latest.current[key] === value) {
        jobs.current[key].onOk();
        setPending((p) => { const n = { ...p }; delete n[key]; return n; });
      }
    });
  }, []);

  const submit = useCallback((key: string, value: boolean, fn: (v: boolean) => Promise<void>, onOk: () => void) => {
    jobs.current[key] = { fn, onOk };
    run(key, value);
  }, [run]);

  const retry = useCallback((key: string) => {
    const p = pendingRef.current[key];
    if (p && jobs.current[key]) run(key, p.value);
  }, [run]);

  const retryAll = useCallback(() => {
    Object.entries(pendingRef.current).forEach(([k, p]) => { if (p.status === "error" && jobs.current[k]) run(k, p.value); });
  }, [run]);

  const discard = useCallback((key: string) => {
    delete latest.current[key];
    setPending((p) => { const n = { ...p }; delete n[key]; return n; });
  }, []);

  const count = Object.keys(pending).length;
  const errors = Object.values(pending).filter((p) => p.status === "error").length;

  // Evita cerrar la pestaña con cambios sin confirmar
  useEffect(() => {
    if (!count) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [count]);

  // Al volver la conexión, reintenta solo
  useEffect(() => {
    const on = () => retryAll();
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [retryAll]);

  return { pending, submit, retry, retryAll, discard, count, errors };
}
