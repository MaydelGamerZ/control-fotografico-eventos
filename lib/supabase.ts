import { createClient } from "@supabase/supabase-js";

// Solo clave pública (publishable/anon). Los permisos reales los imponen RLS y las funciones RPC del servidor.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { persistSession: true, autoRefreshToken: true } },
);

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

/** Enlace privado del panel de una maestra. */
export function maestraLink(token: string) {
  const base = APP_URL || (typeof location !== "undefined" ? location.origin : "");
  return `${base}/maestra/${token}`;
}

export type ErrCode = "CERRADO" | "ACCESO_REVOCADO" | "ENLACE_INVALIDO" | "GRUPO_NO_ENCONTRADO" | null;
export function errCode(e: unknown): ErrCode {
  const m = (e as { message?: string })?.message || "";
  const c = m.split(":")[0];
  return ["CERRADO", "ACCESO_REVOCADO", "ENLACE_INVALIDO", "GRUPO_NO_ENCONTRADO"].includes(c) ? (c as ErrCode) : null;
}

/** Mensaje legible a partir de un error de Supabase/red. */
export function errMsg(e: unknown): string {
  const m = (e as { message?: string })?.message || "";
  if (/failed to fetch|network|load failed/i.test(m)) return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
  if (errCode(e)) return m.slice(m.indexOf(":") + 1).trim();
  if (/duplicate key|unique/i.test(m)) return "Ya existe un registro con ese nombre.";
  return m || "Ocurrió un error. Inténtalo de nuevo.";
}
