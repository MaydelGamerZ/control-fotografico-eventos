"use client";
import { Ban, Link2Off, Lock } from "lucide-react";
import { BrandMark, ThemeToggle } from "./ui";

export function MaestraShell({ academy, children, footer }: { academy?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="safe-t px-5 pt-3 pb-2 max-w-[560px] w-full mx-auto flex items-center gap-3">
        <BrandMark size={44} />
        <div className="min-w-0">
          <div className="text-[15px] font-bold tracking-tight truncate leading-tight">{academy || "FotoControl Eventos"}</div>
          {academy && <div className="text-[12px] text-ink-3 font-medium">Registro de grupos</div>}
        </div>
        <ThemeToggle className="ml-auto" />
      </header>
      <main className="flex-1 w-full max-w-[560px] mx-auto px-5 pb-40">{children}</main>
      {footer}
    </div>
  );
}

export function FooterBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/85 backdrop-blur-xl safe-b pt-3 px-5">
      <div className="max-w-[560px] mx-auto flex gap-3">{children}</div>
    </div>
  );
}

export function StatusScreen({ kind, message }: { kind: "invalid" | "revoked"; message?: string }) {
  const Icon = kind === "revoked" ? Ban : Link2Off;
  return (
    <MaestraShell>
      <div className="pt-16 text-center anim-rise">
        <div className="w-20 h-20 rounded-[26px] bg-red-soft text-red grid place-items-center mx-auto mb-6"><Icon size={34} /></div>
        <h1 className="text-[28px] font-extrabold tracking-tight leading-tight">{kind === "revoked" ? "Enlace revocado" : "Enlace no válido"}</h1>
        <p className="text-ink-2 text-[17px] mt-3 max-w-[32ch] mx-auto">{message || (kind === "revoked" ? "Este enlace ya no está activo." : "Revisa que el enlace esté completo.")}</p>
        {!message && <p className="text-ink-3 text-[15px] mt-6">Pide un enlace nuevo al fotógrafo.</p>}
      </div>
    </MaestraShell>
  );
}

export function ClosedBanner({ deadline }: { deadline: string }) {
  return (
    <div className="rounded-2xl bg-amber-soft text-amber px-4 py-3.5 flex items-start gap-3 text-[15px] font-medium leading-snug" role="status">
      <Lock size={19} className="shrink-0 mt-0.5" />
      <div>
        El registro está cerrado
        {deadline ? <> (límite: {new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mazatlan", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(deadline))})</> : null}
        . Puedes consultar tus grupos, pero ya no modificarlos.
      </div>
    </div>
  );
}
