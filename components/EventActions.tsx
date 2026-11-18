"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, LockOpen, Pencil, Trash2 } from "lucide-react";
import { supabase, errMsg } from "@/lib/supabase";
import { effectiveStatus, type EventRow } from "@/lib/progress";
import { Confirm, useToast } from "./ui";

export function useEventActions(ev: EventRow, onChanged?: () => void) {
  const toast = useToast();
  const router = useRouter();

  const setStatus = async (status: EventRow["status"]) => {
    const { error } = await supabase.rpc("admin_set_event_status", { p_event: ev.id, p_status: status });
    if (error) { toast(errMsg(error), "error"); return false; }
    onChanged?.();
    return true;
  };
  const toggleRegistration = async () => {
    const eff = effectiveStatus(ev);
    if (eff === "open") { if (await setStatus("closed")) toast("Inscripciones cerradas"); return; }
    if (new Date(ev.registration_deadline).getTime() <= Date.now()) {
      toast("La fecha límite ya pasó: amplíala para reabrir.", "error");
      router.push(`/admin/eventos/${ev.id}/editar`);
      return;
    }
    if (await setStatus("open")) toast("Inscripciones abiertas");
  };
  return { setStatus, toggleRegistration };
}

export function EventQuickActions({ ev, onChanged }: { ev: EventRow; onChanged?: () => void }) {
  const a = useEventActions(ev, onChanged);
  const eff = effectiveStatus(ev);
  const canToggle = eff === "open" || eff === "closed" || eff === "draft";
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/admin/eventos/${ev.id}/accesos`} className="btn btn-sm btn-soft"><KeyRound size={17} /> Accesos de maestras</Link>
      <Link href={`/admin/eventos/${ev.id}/editar`} className="btn btn-sm btn-gray"><Pencil size={17} /> Modificar</Link>
      {canToggle && (
        <button className="btn btn-sm btn-gray" onClick={a.toggleRegistration}>
          {eff === "open" ? <><Lock size={17} /> Cerrar registros</> : <><LockOpen size={17} /> {eff === "draft" ? "Abrir registros" : "Reabrir registros"}</>}
        </button>
      )}
    </div>
  );
}

/** Eliminar evento con confirmación (borra también sus accesos, grupos, alumnas y fotografías marcadas). */
export function DeleteEventButton({ ev, groups, students, onDeleted, compact }: {
  ev: EventRow; groups: number; students: number; onDeleted: () => void; compact?: boolean;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const { error } = await supabase.from("events").delete().eq("id", ev.id);
    setBusy(false);
    if (error) { toast(errMsg(error), "error"); return; }
    setOpen(false); toast("Evento eliminado"); onDeleted();
  };
  return (
    <>
      {compact
        ? <button className="icon-btn red" onClick={() => setOpen(true)} aria-label={`Eliminar ${ev.name}`}><Trash2 size={19} /></button>
        : <button className="btn btn-sm btn-danger" onClick={() => setOpen(true)}><Trash2 size={17} /> Eliminar evento</button>}
      <Confirm open={open} busy={busy} danger confirmLabel="Eliminar evento" title="¿Eliminar este evento?" onCancel={() => setOpen(false)} onConfirm={run}
        text={<>Se eliminará <b>{ev.name}</b> con sus accesos de maestras, {groups} {groups === 1 ? "grupo" : "grupos"} y {students} {students === 1 ? "alumna" : "alumnas"}, incluido el avance fotográfico. <b>Esta acción no se puede deshacer</b> y los enlaces de maestras dejarán de funcionar.</>} />
    </>
  );
}
