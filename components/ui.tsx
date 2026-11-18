"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, Moon, Sun, X } from "lucide-react";
import { STATUS_LABEL, type EventStatus } from "@/lib/progress";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Spinner({ size = 20 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin" aria-hidden />;
}

export function PageLoader({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="min-h-[50dvh] grid place-items-center text-ink-2" role="status">
      <div className="flex items-center gap-2.5 text-[15px]"><Spinner /> {label}</div>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl bg-red-soft text-red p-4 text-[15px]">
      <AlertCircle size={20} className="shrink-0 mt-0.5" />
      <div className="flex-1">{message}</div>
      {onRetry && <button onClick={onRetry} className="font-semibold underline underline-offset-2">Reintentar</button>}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="card text-center px-6 py-10 text-ink-2">
      <div className="w-14 h-14 rounded-2xl bg-blue-soft text-blue grid place-items-center mx-auto mb-4">{icon}</div>
      <div className="text-ink font-semibold text-[17px] mb-1">{title}</div>
      <div className="text-[15px] max-w-[34ch] mx-auto">{children}</div>
    </div>
  );
}

export function ProgressBar({ value, tone = "blue", className }: { value: number; tone?: "blue" | "green"; className?: string }) {
  return (
    <div className={cn("h-2.5 rounded-full bg-fill overflow-hidden", className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-[var(--ease-spring)]", tone === "green" ? "bg-green" : "bg-blue")}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function StatusBadge({ status }: { status: EventStatus }) {
  const tone: Record<EventStatus, string> = {
    draft: "pill", open: "pill pill-blue", closed: "pill pill-amber", in_progress: "pill pill-blue", finished: "pill pill-green",
  };
  return (
    <span className={tone[status]}>
      {status === "in_progress" && <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse" />}
      {status === "finished" && <Check size={13} strokeWidth={3} />}
      {STATUS_LABEL[status]}
    </span>
  );
}

/* ---------- Hoja modal (abajo en móvil, centrada en escritorio) ---------- */
export function Sheet({ open, onClose, title, children, size = "md", z = 50 }: {
  open: boolean; onClose: () => void; title?: string; children: React.ReactNode; size?: "sm" | "md" | "lg"; z?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const w = size === "sm" ? "md:w-[420px]" : size === "lg" ? "md:w-[680px]" : "md:w-[540px]";
  return (
    <>
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" style={{ zIndex: z, animation: "fade .25s var(--ease-out) both" }} onClick={onClose} />
      <div
        role="dialog" aria-modal="true" aria-label={title}
        className={cn("fixed inset-x-0 bottom-0 max-h-[92dvh] flex flex-col bg-canvas rounded-t-[28px] shadow-pop",
          "md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:rounded-[28px] md:max-h-[86dvh]", w)}
        style={{ zIndex: z + 1, animation: "sheetUp .5s var(--ease-spring) both" }}
      >
        <div className="md:hidden w-10 h-1.5 rounded-full bg-ink/15 mx-auto mt-2.5 shrink-0" />
        <div className="flex items-center justify-between pl-6 pr-3 pt-3 pb-1 shrink-0">
          <h2 className="text-[20px] font-bold tracking-tight">{title}</h2>
          <button onClick={onClose} className="icon-btn" aria-label="Cerrar"><X size={22} /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pt-2 pb-[max(env(safe-area-inset-bottom),20px)]">{children}</div>
      </div>
    </>
  );
}

export function Confirm({ open, title, text, confirmLabel = "Confirmar", danger, busy, onConfirm, onCancel }: {
  open: boolean; title: string; text: React.ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Sheet open={open} onClose={busy ? () => {} : onCancel} title={title} size="sm" z={80}>
      <p className="text-ink-2 text-[16px] leading-relaxed mb-5">{text}</p>
      <div className="flex gap-3">
        <button className="btn btn-gray flex-1" onClick={onCancel} disabled={busy}>Cancelar</button>
        <button className={cn("btn flex-1", danger ? "btn-danger-solid" : "")} onClick={onConfirm} disabled={busy}>
          {busy ? <Spinner /> : confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- Avisos ---------- */
type ToastKind = "ok" | "error";
const ToastCtx = createContext<(m: string, k?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [t, setT] = useState<{ m: string; k: ToastKind; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((m: string, k: ToastKind = "ok") => {
    clearTimeout(timer.current);
    setT({ m, k, id: Date.now() });
    timer.current = setTimeout(() => setT(null), k === "error" ? 5000 : 2400);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <div key={t.id} role="status" aria-live="polite"
          className={cn("fixed left-1/2 z-[100] flex items-center gap-2 rounded-full px-5 py-3 text-[15px] font-semibold shadow-pop max-w-[calc(100vw-32px)]",
            t.k === "error" ? "bg-red text-white" : "bg-ink text-canvas")}
          style={{ bottom: "max(env(safe-area-inset-bottom), 20px)", animation: "toastIn .4s var(--ease-spring) both", transform: "translateX(-50%)" }}>
          {t.k === "error" ? <AlertCircle size={18} /> : <Check size={18} />} {t.m}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

export function BrandMark({ size = 36 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.webp" alt="FotoControl Eventos" width={size} height={size} className="shrink-0 object-contain select-none" style={{ width: size, height: size }} draggable={false} />;
}

/** Botón claro/oscuro. Sin elección guardada sigue el tema del sistema. */
export function ThemeToggle({ className, label }: { className?: string; label?: boolean }) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => { const t = document.documentElement.dataset.theme; setDark(t ? t === "dark" : mq.matches); };
    sync(); mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
    setDark(!dark);
  };
  const text = dark ? "Modo claro" : "Modo oscuro";
  return label ? (
    <button onClick={toggle} className={cn("flex items-center gap-3 h-12 px-4 rounded-2xl font-semibold text-ink-2 hover:bg-fill w-full", className)}>
      {dark ? <Sun size={20} /> : <Moon size={20} />} {text}
    </button>
  ) : (
    <button onClick={toggle} className={cn("icon-btn", className)} aria-label={`Cambiar a ${text.toLowerCase()}`} title={text}>
      {dark ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}
