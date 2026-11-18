"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Ban, Check, Copy, KeyRound, MessageCircle, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { supabase, errMsg, maestraLink } from "@/lib/supabase";
import { fmtDate, fmtDateTime } from "@/lib/dates";
import { useEventData } from "@/lib/useEventData";
import type { Access, EventRow } from "@/lib/progress";
import { Confirm, Empty, ErrorBox, PageLoader, Sheet, Spinner, cn, useToast } from "@/components/ui";

export default function Accesos() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { event, accesses, groups, loading, error, notFound, reload } = useEventData(id);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "revoke" | "regenerate"; a: Access }>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");

  if (loading) return <PageLoader />;
  if (notFound || !event) return <ErrorBox message="Evento no encontrado." />;

  const run = async (fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { toast(errMsg(error), "error"); return false; }
    toast(ok); await reload(); return true;
  };

  const copy = async (a: Access) => {
    try { await navigator.clipboard.writeText(maestraLink(a.token)); toast("Enlace copiado"); }
    catch { toast("No se pudo copiar. Selecciona el enlace y cópialo.", "error"); }
  };
  const whatsapp = (a: Access, ev: EventRow) => {
    const text = `Hola, este es tu enlace privado para registrar tus grupos y alumnas de ${ev.name} (${ev.academy}). Puedes hacer cambios hasta el ${fmtDateTime(ev.registration_deadline)}:\n${maestraLink(a.token)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  const count = (a: Access) => groups.filter((g) => g.access_id === a.id).length;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => supabase.rpc("admin_create_access", { p_event: id, p_label: label }), "Acceso creado")) { setLabel(""); setCreating(false); }
  };

  return (
    <>
      <Link href={`/admin/eventos/${id}`} className="inline-flex items-center gap-1.5 text-blue font-semibold mb-4"><ArrowLeft size={18} /> {event.name}</Link>
      <div className="flex items-end justify-between gap-4 mb-2">
        <h1 className="text-[32px] font-extrabold tracking-tight leading-tight">Accesos de maestras</h1>
        <button className="btn btn-sm" onClick={() => setCreating(true)}><Plus size={18} /> Crear acceso</button>
      </div>
      <p className="text-ink-2 mb-6 max-w-[60ch]">Cada enlace abre un espacio independiente: la maestra solo ve y edita los grupos creados con su enlace. No necesita cuenta ni contraseña.</p>
      {error && <div className="mb-4"><ErrorBox message={error} onRetry={reload} /></div>}

      {accesses.length === 0 ? (
        <Empty icon={<KeyRound size={26} />} title="Aún no hay accesos">
          Crea un acceso y compártelo por WhatsApp con la maestra.
          <div className="mt-5"><button className="btn" onClick={() => setCreating(true)}><Plus size={20} /> Crear acceso</button></div>
        </Empty>
      ) : (
        <div className="grid gap-3.5 lg:grid-cols-2">
          {accesses.map((a, i) => {
            const revoked = a.status === "revoked";
            return (
              <article key={a.id} className="card p-5 anim-rise" style={{ ["--i" as string]: Math.min(i, 8) }}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {editing === a.id ? (
                      <div className="flex items-center gap-1.5">
                        <input autoFocus className="input !h-11 !text-[16px]" value={editVal} maxLength={60} onChange={(e) => setEditVal(e.target.value)} aria-label="Etiqueta del acceso"
                          onKeyDown={async (e) => { if (e.key === "Escape") setEditing(null); if (e.key === "Enter") { if (await run(() => supabase.from("teacher_accesses").update({ label: editVal.trim() || null }).eq("id", a.id), "Etiqueta guardada")) setEditing(null); } }} />
                        <button className="icon-btn blue" aria-label="Guardar" onClick={async () => { if (await run(() => supabase.from("teacher_accesses").update({ label: editVal.trim() || null }).eq("id", a.id), "Etiqueta guardada")) setEditing(null); }}><Check size={20} /></button>
                        <button className="icon-btn" aria-label="Cancelar" onClick={() => setEditing(null)}><X size={20} /></button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <h3 className="text-[19px] font-bold tracking-tight truncate">{a.label || "Acceso sin etiqueta"}</h3>
                        <button className="icon-btn !w-9 !h-9" aria-label="Cambiar etiqueta" onClick={() => { setEditing(a.id); setEditVal(a.label ?? ""); }}><Pencil size={16} /></button>
                      </div>
                    )}
                    <div className="text-[13.5px] text-ink-2 mt-0.5">
                      Creado {fmtDate(a.created_at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })} · <b className="text-ink">{count(a)}</b> {count(a) === 1 ? "grupo" : "grupos"}
                    </div>
                  </div>
                  <span className={cn("pill shrink-0", revoked ? "pill-red" : "pill-green")}>{revoked ? "Revocado" : "Activo"}</span>
                </div>

                {revoked ? (
                  <p className="mt-3 text-[14px] text-ink-2">Revocado el {a.revoked_at ? fmtDateTime(a.revoked_at) : ""}. El enlace dejó de funcionar; los grupos se conservan.</p>
                ) : (
                  <div className="mt-3 bg-fill rounded-2xl pl-3.5 pr-1.5 py-1.5 flex items-center gap-1">
                    <span className="flex-1 min-w-0 truncate text-[13.5px] text-ink-2 select-all">{maestraLink(a.token)}</span>
                    <button className="icon-btn blue" onClick={() => copy(a)} aria-label="Copiar enlace"><Copy size={18} /></button>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {!revoked && <>
                    <button className="btn btn-sm btn-soft" onClick={() => copy(a)}><Copy size={16} /> Copiar</button>
                    <button className="btn btn-sm btn-soft" onClick={() => whatsapp(a, event)}><MessageCircle size={16} /> WhatsApp</button>
                  </>}
                  <button className="btn btn-sm btn-gray" onClick={() => (revoked ? run(() => supabase.rpc("admin_regenerate_access", { p_access: a.id }), "Acceso reactivado con enlace nuevo") : setConfirm({ kind: "regenerate", a }))} disabled={busy}>
                    <RefreshCw size={16} /> {revoked ? "Reactivar con enlace nuevo" : "Regenerar"}
                  </button>
                  {!revoked && <button className="btn btn-sm btn-danger" onClick={() => setConfirm({ kind: "revoke", a })}><Ban size={16} /> Revocar</button>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Sheet open={creating} onClose={() => setCreating(false)} title="Crear acceso" size="sm">
        <form onSubmit={create}>
          <label className="label" htmlFor="al">Etiqueta interna <span className="font-normal text-ink-3">(opcional)</span></label>
          <input id="al" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={`Acceso ${accesses.length + 1}`} maxLength={60} autoFocus />
          <p className="text-[13.5px] text-ink-2 mt-2 mb-5">Solo la ves tú; sirve para distinguir los enlaces. No es el nombre de la maestra.</p>
          <button className="btn w-full" disabled={busy}>{busy ? <Spinner /> : "Crear acceso"}</button>
        </form>
      </Sheet>

      <Confirm open={confirm?.kind === "revoke"} danger busy={busy} title="¿Revocar este enlace?" confirmLabel="Revocar" onCancel={() => setConfirm(null)}
        text={<>El enlace de <b>{confirm?.a.label}</b> dejará de funcionar de inmediato, incluso si la maestra lo tiene abierto. Sus grupos y alumnas se conservan.</>}
        onConfirm={async () => { if (confirm && await run(() => supabase.rpc("admin_revoke_access", { p_access: confirm.a.id }), "Enlace revocado")) setConfirm(null); }} />
      <Confirm open={confirm?.kind === "regenerate"} busy={busy} title="¿Regenerar el enlace?" confirmLabel="Regenerar" onCancel={() => setConfirm(null)}
        text={<>Se creará un enlace nuevo para <b>{confirm?.a.label}</b> y el anterior dejará de funcionar. Los grupos ya registrados se conservan y seguirán asociados al acceso.</>}
        onConfirm={async () => { if (confirm && await run(() => supabase.rpc("admin_regenerate_access", { p_access: confirm.a.id }), "Enlace regenerado")) setConfirm(null); }} />
    </>
  );
}
