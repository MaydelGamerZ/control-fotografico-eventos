"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import { supabase, errMsg } from "@/lib/supabase";
import { fmtDateTime } from "@/lib/dates";
import { groupStats, studentCount, studentState, STUDENT_LABEL, type Access, type GPhoto, type Group, type SPhoto, type Student } from "@/lib/progress";
import { Confirm, ErrorBox, Sheet, Spinner, cn, useToast } from "./ui";
import { normName } from "./StudentListEditor";

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function GroupStatusPill({ status }: { status: "pending" | "in_progress" | "completed" }) {
  if (status === "completed") return <span className="pill pill-green"><Check size={13} strokeWidth={3} /> Completado</span>;
  if (status === "in_progress") return <span className="pill pill-blue">En proceso</span>;
  return <span className="pill">Pendiente</span>;
}

/* ============ Agregar grupo manualmente ============ */
export function AddGroupSheet({ open, eventId, onClose, onDone }: { open: boolean; eventId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [list, setList] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!normName(name)) { setErr("Escribe el nombre del grupo."); return; }
    setBusy(true); setErr("");
    const students = list.split(/\r?\n/).map(normName).filter(Boolean);
    const { error } = await supabase.rpc("admin_add_group", { p_event: eventId, p_name: normName(name), p_students: students });
    setBusy(false);
    if (error) { setErr(errMsg(error)); return; }
    toast("Grupo agregado"); setName(""); setList(""); onDone(); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title="Agregar grupo">
      <form onSubmit={save} className="space-y-4">
        <div><label className="label" htmlFor="ag-n">Nombre del grupo</label><input id="ag-n" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
        <div>
          <label className="label" htmlFor="ag-l">Alumnas (una por línea, opcional)</label>
          <textarea id="ag-l" rows={5} className="input !h-auto py-3 leading-relaxed" value={list} onChange={(e) => setList(e.target.value)} placeholder={"Ana Pérez\nLucía Gómez"} />
        </div>
        {err && <ErrorBox message={err} />}
        <button className="btn w-full" disabled={busy}>{busy ? <Spinner /> : "Agregar grupo"}</button>
      </form>
    </Sheet>
  );
}

/* ============ Detalle de grupo ============ */
export function GroupSheet({ group, students, sphotos, gphotos, accesses, onClose, onChanged }: {
  group: Group; students: Student[]; sphotos: SPhoto[]; gphotos: GPhoto[]; accesses: Access[]; onClose: () => void; onChanged: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [val, setVal] = useState("");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [editGroup, setEditGroup] = useState(false);
  const [gName, setGName] = useState(group.name);
  const [confirm, setConfirm] = useState<null | { kind: "group" } | { kind: "student"; s: Student }>(null);

  const stats = useMemo(() => groupStats(group, students, sphotos, gphotos), [group, students, sphotos, gphotos]);
  const sorted = useMemo(() => [...students].sort((a, b) => a.position - b.position), [students]);
  const list = sorted.filter((s) => norm(s.full_name).includes(norm(q.trim())));

  useEffect(() => { setGName(group.name); }, [group.name]);

  const run = async (fn: () => PromiseLike<{ error: unknown }>, ok?: string) => {
    setBusy(true); setErr("");
    const { error } = await fn();
    setBusy(false);
    if (error) { setErr(errMsg(error)); return false; }
    await onChanged(); if (ok) toast(ok);
    return true;
  };

  const move = async (id: string, dir: -1 | 1) => {
    const ids = sorted.map((s) => s.id);
    const i = ids.indexOf(id), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await run(() => supabase.rpc("admin_reorder_students", { p_group: group.id, p_ids: ids }));
  };

  const photosOf = (s: Student) => studentCount(sphotos, s.id);

  return (
    <>
      <Sheet open onClose={onClose} title={group.name} size="lg">
        <div className="card divide-y divide-line mb-4">
          <Info k="Folio" v={<span className="font-mono tracking-wider">{group.folio}</span>} />
          <Info k="Registrado" v={fmtDateTime(group.created_at)} />
          <Info k="Origen" v={group.access_id ? (accesses.find((a) => a.id === group.access_id)?.label ?? "Acceso de maestra") : "Creado por el administrador"} />
          <Info k="Estado fotográfico" v={<GroupStatusPill status={stats.status} />} />
          <Info k="Fotos individuales" v={`${stats.indivDone}/${stats.indivRequired}`} />
          <Info k="Fotos grupales" v={`${stats.groupDone}/2${stats.groupPending ? ` · ${stats.groupPending} pendiente${stats.groupPending > 1 ? "s" : ""}` : ""}`} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <button className="btn btn-sm btn-soft" onClick={() => setEditGroup(true)}><Pencil size={16} /> Editar grupo</button>
          <button className="btn btn-sm btn-danger" onClick={() => setConfirm({ kind: "group" })}><Trash2 size={16} /> Eliminar</button>
          {group.finished_at && (
            <button className="btn btn-sm btn-gray col-span-2" disabled={busy} onClick={() => run(() => supabase.rpc("reopen_group", { p_group: group.id }), "Grupo reabierto")}>
              <RotateCcw size={16} /> Reabrir grupo (conserva el historial)
            </button>
          )}
        </div>

        {err && <div className="mb-3"><ErrorBox message={err} /></div>}

        <div className="flex items-center justify-between mb-2">
          <div className="label !mb-0">Alumnas ({students.length})</div>
          {stats.absent > 0 && <span className="pill">{stats.absent} ausente{stats.absent > 1 ? "s" : ""}</span>}
        </div>
        <div className="relative mb-3">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
          <label className="sr-only" htmlFor="gs-q">Buscar alumna</label>
          <input id="gs-q" type="search" className="input !pl-11 !h-12" placeholder="Buscar alumna" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {list.length === 0 ? (
          <div className="card p-6 text-center text-ink-2">{q ? "Ninguna alumna coincide." : "Este grupo aún no tiene alumnas."}</div>
        ) : (
          <ul className="card divide-y divide-line">
            {list.map((s) => {
              const idx = sorted.findIndex((x) => x.id === s.id);
              const st = studentState(s, photosOf(s));
              return (
                <li key={s.id} className="flex items-center gap-2 pl-4 pr-1.5 py-1.5">
                  <span className="w-6 text-[13px] text-ink-3 tabular-nums text-right">{idx + 1}</span>
                  {editing === s.id ? (
                    <>
                      <input autoFocus className="input !h-11 !text-[16px] flex-1 min-w-0" value={val} maxLength={120} onChange={(e) => setVal(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === "Escape") setEditing(null);
                          if (e.key === "Enter" && normName(val).length >= 2) { if (await run(() => supabase.from("students").update({ full_name: normName(val) }).eq("id", s.id), "Nombre actualizado")) setEditing(null); }
                        }} aria-label="Editar nombre" />
                      <button className="icon-btn blue" disabled={busy || normName(val).length < 2} aria-label="Guardar"
                        onClick={async () => { if (await run(() => supabase.from("students").update({ full_name: normName(val) }).eq("id", s.id), "Nombre actualizado")) setEditing(null); }}><Check size={20} /></button>
                      <button className="icon-btn" aria-label="Cancelar" onClick={() => setEditing(null)}><X size={20} /></button>
                    </>
                  ) : (
                    <>
                      <div className="flex-1 min-w-0 py-1.5">
                        <div className="text-[16px] break-words">{s.full_name}</div>
                        <div className="text-[12.5px] text-ink-3">{st === "absent" ? "Ausente" : `${STUDENT_LABEL[st]} · ${photosOf(s)}/3`}</div>
                      </div>
                      <button className="icon-btn" disabled={busy || idx === 0 || !!q} aria-label="Subir" onClick={() => move(s.id, -1)}><ArrowUp size={18} /></button>
                      <button className="icon-btn" disabled={busy || idx === sorted.length - 1 || !!q} aria-label="Bajar" onClick={() => move(s.id, 1)}><ArrowDown size={18} /></button>
                      <button className="icon-btn blue" aria-label={`Editar ${s.full_name}`} onClick={() => { setEditing(s.id); setVal(s.full_name); }}><Pencil size={18} /></button>
                      <button className="icon-btn red" aria-label={`Eliminar ${s.full_name}`} onClick={() => setConfirm({ kind: "student", s })}><Trash2 size={18} /></button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <form className="flex gap-2.5 mt-4" onSubmit={async (e) => {
          e.preventDefault();
          if (normName(newName).length < 2) return;
          if (await run(() => supabase.rpc("admin_add_student", { p_group: group.id, p_name: normName(newName) }), "Alumna agregada")) setNewName("");
        }}>
          <label className="sr-only" htmlFor="gs-new">Agregar alumna</label>
          <input id="gs-new" className="input flex-1" placeholder="Agregar alumna manualmente" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} />
          <button className="btn !px-0 w-[52px]" aria-label="Agregar" disabled={busy || normName(newName).length < 2}><Plus size={22} /></button>
        </form>
      </Sheet>

      <Sheet open={editGroup} onClose={() => setEditGroup(false)} title="Editar grupo" size="sm" z={70}>
        <div className="space-y-4">
          <div><label className="label" htmlFor="eg-n">Nombre del grupo</label><input id="eg-n" className="input" value={gName} onChange={(e) => setGName(e.target.value)} maxLength={80} /></div>
          <button className="btn w-full" disabled={busy || !normName(gName)}
            onClick={async () => { if (await run(() => supabase.from("groups").update({ name: normName(gName) }).eq("id", group.id), "Grupo actualizado")) setEditGroup(false); }}>
            {busy ? <Spinner /> : "Guardar"}
          </button>
        </div>
      </Sheet>

      <Confirm
        open={!!confirm} danger busy={busy} confirmLabel="Eliminar" onCancel={() => setConfirm(null)}
        title={confirm?.kind === "group" ? "¿Eliminar grupo?" : "¿Eliminar alumna?"}
        text={confirm?.kind === "group"
          ? <>Se eliminará <b>{group.name}</b> con sus {students.length} alumnas{stats.done > 0 ? ` y ${stats.done} fotografías marcadas` : ""}. Esta acción no se puede deshacer.</>
          : confirm?.kind === "student"
            ? <>Se eliminará a <b>{confirm.s.full_name}</b>{photosOf(confirm.s) > 0 ? <> y se perderán sus <b>{photosOf(confirm.s)} fotografías marcadas</b></> : null}. Esta acción no se puede deshacer.</>
            : ""}
        onConfirm={async () => {
          if (!confirm) return;
          if (confirm.kind === "group") { if (await run(() => supabase.from("groups").delete().eq("id", group.id), "Grupo eliminado")) { setConfirm(null); onClose(); } }
          else if (await run(() => supabase.from("students").delete().eq("id", confirm.s.id), "Alumna eliminada")) setConfirm(null);
        }}
      />
    </>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className={cn("flex items-center justify-between gap-6 px-4 py-3")}><span className="text-ink-2 text-[15px]">{k}</span><span className="font-semibold text-right min-w-0 break-words">{v}</span></div>;
}
