"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, ArrowRight, Camera, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, CloudCheck, CloudOff,
  Flag, ListChecks, RotateCcw, UserX, UserCheck, Users,
} from "lucide-react";
import { supabase, errMsg } from "@/lib/supabase";
import { effectiveStatus, eventStats, groupStats, studentState, type GPhoto, type Group, type SPhoto, type Student } from "@/lib/progress";
import { useEventData } from "@/lib/useEventData";
import { useSync } from "@/lib/useSync";
import { Confirm, ErrorBox, PageLoader, ProgressBar, Sheet, Spinner, ThemeToggle, cn, useToast } from "@/components/ui";

type View = "groups" | "student" | "group";

export default function Sesion() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { event, groups, students, sphotos, gphotos, loading, error, notFound, reload, patch } = useEventData(id);
  const sync = useSync();

  const [view, setView] = useState<View>("groups");
  const [gid, setGid] = useState<string | null>(null);
  const [sid, setSid] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "pending" | "progress" | "done" | "absent">("all");
  const [auto, setAuto] = useState(false);
  const [confirm, setConfirm] = useState<null | "absent" | "finishGroup" | "finishEvent" | "start">(null);
  const [busy, setBusy] = useState(false);
  const restored = useRef(false);
  const autoTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const storeKey = `sesion:${id}`;

  /* ---- Datos efectivos: servidor + cambios pendientes (optimista) ---- */
  const effS = useMemo<SPhoto[]>(() => {
    const m = new Map<string, SPhoto>();
    sphotos.forEach((p) => m.set(`s:${p.student_id}:${p.pose}`, p));
    Object.entries(sync.pending).forEach(([k, p]) => {
      if (!k.startsWith("s:")) return;
      const [, student_id, pose] = k.split(":");
      m.set(k, { student_id, pose: Number(pose), done: p.value });
    });
    return [...m.values()];
  }, [sphotos, sync.pending]);
  const effG = useMemo<GPhoto[]>(() => {
    const m = new Map<string, GPhoto>();
    gphotos.forEach((p) => m.set(`g:${p.group_id}:${p.shot}`, p));
    Object.entries(sync.pending).forEach(([k, p]) => {
      if (!k.startsWith("g:")) return;
      const [, group_id, shot] = k.split(":");
      m.set(k, { group_id, shot: Number(shot), done: p.value });
    });
    return [...m.values()];
  }, [gphotos, sync.pending]);

  const stats = useMemo(() => eventStats(groups, students, effS, effG), [groups, students, effS, effG]);
  const group = groups.find((g) => g.id === gid) ?? null;
  const gStats = group ? groupStats(group, students, effS, effG) : null;
  const ordered = useMemo(() => (group ? students.filter((s) => s.group_id === group.id).sort((a, b) => a.position - b.position) : []), [group, students]);
  const idx = Math.max(0, ordered.findIndex((s) => s.id === sid));
  const student = ordered[idx] ?? null;
  const countOf = (sId: string) => effS.filter((p) => p.student_id === sId && p.done).length;

  /* ---- Restaurar posición tras cerrar/abrir ---- */
  useEffect(() => {
    if (restored.current || loading || !groups.length) return;
    restored.current = true;
    try {
      const raw = JSON.parse(localStorage.getItem(storeKey) || "null");
      setAuto(localStorage.getItem("sesion:auto") === "1");
      if (raw?.gid && groups.some((g) => g.id === raw.gid)) { setGid(raw.gid); setSid(raw.sid ?? null); setView(raw.view ?? "groups"); }
    } catch {}
  }, [loading, groups, storeKey]);
  useEffect(() => {
    if (!restored.current) return;
    try { localStorage.setItem(storeKey, JSON.stringify({ gid, sid, view })); } catch {}
  }, [gid, sid, view, storeKey]);
  useEffect(() => { try { localStorage.setItem("sesion:auto", auto ? "1" : "0"); } catch {} }, [auto]);
  useEffect(() => () => clearTimeout(autoTimer.current), []);
  // Si el grupo o la alumna desaparecen (eliminados desde otro dispositivo)
  useEffect(() => {
    if (!loading && gid && !group) { setGid(null); setSid(null); setView("groups"); }
    else if (group && sid && !ordered.some((s) => s.id === sid)) setSid(ordered[0]?.id ?? null);
  }, [loading, gid, group, sid, ordered]);

  if (loading) return <PageLoader label="Abriendo sesión…" />;
  if (notFound || !event) return <div className="p-5"><ErrorBox message="Evento no encontrado." /></div>;

  const eff = effectiveStatus(event);
  const finishedEvent = eff === "finished";
  const locked = finishedEvent || !!group?.finished_at;

  /* ---- Acciones ---- */
  const openGroup = (g: Group) => {
    const list = students.filter((s) => s.group_id === g.id).sort((a, b) => a.position - b.position);
    const first = list.find((s) => s.attendance === "present" && countOf(s.id) < 3) ?? list[0];
    setGid(g.id); setSid(first?.id ?? null);
    setView(g.finished_at ? "group" : "student");
    window.scrollTo({ top: 0 });
  };

  const togglePhoto = (pose: number) => {
    if (!student || locked || student.attendance === "absent") return;
    const key = `s:${student.id}:${pose}`;
    const p = sync.pending[key];
    if (p?.status === "error") { sync.retry(key); return; }
    const current = p ? p.value : effS.some((x) => x.student_id === student.id && x.pose === pose && x.done);
    const next = !current;
    if (navigator.vibrate) navigator.vibrate(next ? 12 : 6);
    sync.submit(key, next,
      async (v) => { const { error } = await supabase.rpc("set_student_photo", { p_student: student.id, p_pose: pose, p_done: v }); if (error) throw error; },
      () => {
        patch.studentPhoto(student.id, pose, next);
        if (next && auto) {
          const after = effS.filter((x) => x.student_id === student.id && x.done && x.pose !== pose).length + 1;
          if (after >= 3) { clearTimeout(autoTimer.current); autoTimer.current = setTimeout(() => goNextPending(), 1100); }
        }
      });
  };

  const toggleGroupPhoto = (shot: number) => {
    if (!group || locked) return;
    const key = `g:${group.id}:${shot}`;
    const p = sync.pending[key];
    if (p?.status === "error") { sync.retry(key); return; }
    const current = p ? p.value : effG.some((x) => x.group_id === group.id && x.shot === shot && x.done);
    if (navigator.vibrate) navigator.vibrate(current ? 6 : 12);
    sync.submit(key, !current,
      async (v) => { const { error } = await supabase.rpc("set_group_photo", { p_group: group.id, p_shot: shot, p_done: v }); if (error) throw error; },
      () => patch.groupPhoto(group.id, shot, !current));
  };

  const goTo = (i: number) => { clearTimeout(autoTimer.current); const s = ordered[Math.max(0, Math.min(ordered.length - 1, i))]; if (s) setSid(s.id); };
  const goNext = () => { if (idx < ordered.length - 1) goTo(idx + 1); };
  const nextPendingIndex = () => {
    for (let k = 1; k < ordered.length; k++) {
      const i = (idx + k) % ordered.length;
      if (ordered[i].attendance === "present" && countOf(ordered[i].id) < 3) return i;
    }
    return -1;
  };
  const goNextPending = () => { const i = nextPendingIndex(); if (i >= 0) goTo(i); else setView("group"); };

  const setAbsent = async (absent: boolean) => {
    if (!student) return;
    setBusy(true);
    const { error } = await supabase.rpc("set_attendance", { p_student: student.id, p_absent: absent });
    setBusy(false); setConfirm(null);
    if (error) { toast(errMsg(error), "error"); return; }
    patch.attendance(student.id, absent);
    toast(absent ? "Marcada como ausente" : "Ausencia quitada");
    if (absent) goNext();
  };

  const finishGroup = async () => {
    if (!group) return;
    setBusy(true);
    const { error } = await supabase.rpc("finish_group", { p_group: group.id });
    setBusy(false); setConfirm(null);
    if (error) { toast(errMsg(error), "error"); reload(); return; }
    patch.groupFinished(group.id, true);
    toast("Grupo finalizado");
  };
  const reopenGroup = async () => {
    if (!group) return;
    setBusy(true);
    const { error } = await supabase.rpc("reopen_group", { p_group: group.id });
    setBusy(false);
    if (error) { toast(errMsg(error), "error"); return; }
    patch.groupFinished(group.id, false);
    toast("Grupo reabierto");
  };
  const nextGroup = () => {
    const i = groups.findIndex((g) => g.id === gid);
    const n = [...groups.slice(i + 1), ...groups.slice(0, i)].find((g) => !g.finished_at);
    if (n) openGroup(n); else { setView("groups"); toast("No quedan grupos pendientes"); }
  };
  const startSession = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_set_event_status", { p_event: id, p_status: "in_progress" });
    setBusy(false); setConfirm(null);
    if (error) { toast(errMsg(error), "error"); return; }
    reload();
  };
  const finishEvent = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_set_event_status", { p_event: id, p_status: "finished" });
    setBusy(false); setConfirm(null);
    if (error) { toast(errMsg(error), "error"); return; }
    toast("Evento finalizado"); reload();
  };

  /* ---- Estado de guardado (barra superior) ---- */
  const SaveChip = () => sync.errors > 0 ? (
    <button onClick={sync.retryAll} className="pill pill-red !h-9 !px-3.5 active:scale-95"><CloudOff size={15} /> {sync.errors} sin guardar · Reintentar</button>
  ) : sync.count > 0 ? (
    <span className="pill pill-blue !h-9"><Spinner size={14} /> Guardando…</span>
  ) : (
    <span className="pill pill-green !h-9"><CloudCheck size={15} /> Guardado</span>
  );

  /* ---- La sesión no está en curso ---- */
  if (eff !== "in_progress" && eff !== "finished") {
    return (
      <div className="min-h-dvh grid place-items-center p-6 text-center">
        <div className="max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-blue-soft text-blue grid place-items-center mx-auto mb-5"><Camera size={30} /></div>
          <h1 className="text-[26px] font-extrabold tracking-tight">La sesión aún no ha iniciado</h1>
          <p className="text-ink-2 mt-2 mb-6">Al iniciarla se cierran los registros de las maestras.</p>
          <button className="btn btn-lg w-full" onClick={() => setConfirm("start")} disabled={groups.length === 0}>Iniciar sesión fotográfica</button>
          <Link href={`/admin/eventos/${id}`} className="btn btn-ghost mt-2 w-full">Volver al evento</Link>
          <Confirm open={confirm === "start"} busy={busy} title="Iniciar sesión fotográfica" text="Se cerrarán los registros de las maestras." confirmLabel="Iniciar" onCancel={() => setConfirm(null)} onConfirm={startSession} />
        </div>
      </div>
    );
  }

  /* ============ Vista 1: grupos y progreso general ============ */
  if (view === "groups" || !group || !gStats) {
    return (
      <div className="min-h-dvh pb-12">
        <header className="safe-t sticky top-0 z-20 bg-canvas/85 backdrop-blur-xl px-4 pb-2.5 flex items-center gap-2">
          <Link href={`/admin/eventos/${id}`} className="icon-btn" aria-label="Volver al evento"><ArrowLeft size={22} /></Link>
          <div className="flex-1 min-w-0"><div className="text-[12px] font-bold uppercase tracking-[0.1em] text-blue">Sesión fotográfica</div><div className="font-bold truncate leading-tight">{event.name}</div></div>
          <SaveChip /><ThemeToggle />
        </header>
        <div className="max-w-[720px] mx-auto px-4">
          {error && <div className="mb-3"><ErrorBox message={error} onRetry={reload} /></div>}
          <section className="card p-5 mt-2">
            <div className="flex items-end justify-between"><div className="text-[44px] font-extrabold tracking-tight leading-none tabular-nums text-blue">{stats.percent}<span className="text-[24px]">%</span></div>
              <div className="text-ink-2 text-[14px] text-right">avance global<br /><b className="text-ink">{stats.groupsCompleted}/{stats.groups}</b> grupos</div></div>
            <ProgressBar className="mt-3 !h-3" value={stats.percent} tone={stats.percent === 100 ? "green" : "blue"} />
            <dl className="grid grid-cols-3 gap-3 mt-4 text-center">
              <Mini k="Alumnas completas" v={`${stats.studentsCompleted}/${stats.students - stats.studentsAbsent}`} />
              <Mini k="Fotos indiv. pend." v={stats.indivPending} />
              <Mini k="Fotos grup. pend." v={stats.groupPhotosPending} />
              <Mini k="Ausentes" v={stats.studentsAbsent} />
              <Mini k="Grupos pend." v={stats.groupsPending} />
              <Mini k="Alumnas" v={stats.students} />
            </dl>
          </section>

          <h2 className="text-[20px] font-bold tracking-tight mt-6 mb-3">Grupos</h2>
          <ul className="space-y-3">
            {groups.map((g, i) => {
              const s = stats.per[i];
              return (
                <li key={g.id}>
                  <button onClick={() => openGroup(g)} className={cn("card w-full text-left p-4 flex items-center gap-4 active:scale-[0.985] transition-transform", g.id === gid && "ring-2 ring-blue")}>
                    <div className={cn("w-12 h-12 rounded-2xl grid place-items-center shrink-0 font-bold", s.status === "completed" ? "bg-green text-white" : s.status === "in_progress" ? "bg-blue-soft text-blue" : "bg-fill text-ink-2")}>
                      {s.status === "completed" ? <Check size={24} strokeWidth={3} /> : i + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-[17px] truncate">{g.name}</h3>
                        <span className={cn("text-[13px] font-semibold shrink-0", s.status === "completed" ? "text-green" : s.status === "in_progress" ? "text-blue" : "text-ink-3")}>
                          {s.status === "completed" ? "Completado" : s.status === "in_progress" ? "En proceso" : "Pendiente"}</span></div>
                      <div className="text-[13.5px] text-ink-2 truncate">{s.total} alumnas · {s.completed} listas · {s.pendingStudents} pend.{s.absent ? ` · ${s.absent} aus.` : ""} · grupales {s.groupDone}/2</div>
                      <ProgressBar className="mt-2 !h-1.5" value={s.percent} tone={s.status === "completed" ? "green" : "blue"} />
                    </div>
                    <ChevronRight size={20} className="text-ink-3 shrink-0" />
                  </button>
                </li>
              );
            })}
          </ul>

          {!finishedEvent ? (
            <button className="btn btn-lg btn-green w-full mt-7" disabled={!stats.allFinished} onClick={() => setConfirm("finishEvent")}>
              <Flag size={21} /> {stats.allFinished ? "Finalizar evento" : `Faltan ${stats.groupsPending} grupo(s) por finalizar`}
            </button>
          ) : (
            <p className="flex items-center justify-center gap-2 text-green font-bold mt-7"><CheckCircle2 size={20} /> Evento finalizado</p>
          )}
        </div>
        <Confirm open={confirm === "finishEvent"} busy={busy} title="¿Finalizar el evento?" text="Todos los grupos están completos. La información se conserva para consultas posteriores." confirmLabel="Finalizar evento" onCancel={() => setConfirm(null)} onConfirm={finishEvent} />
      </div>
    );
  }

  /* ============ Vista 3: fotografías grupales ============ */
  if (view === "group") {
    const missing: string[] = [];
    if (gStats.pendingStudents > 0) missing.push(`${gStats.pendingStudents} alumna(s) con fotografías individuales pendientes`);
    [1, 2].forEach((n) => { if (!effG.some((x) => x.group_id === group.id && x.shot === n && x.done)) missing.push(`Fotografía grupal ${n}`); });
    const finished = !!group.finished_at;
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar event={event.name} group={group.name} onBack={() => setView("student")} onList={() => setView("groups")} listLabel="Grupos" chip={<SaveChip />} />
        <div className="flex-1 w-full max-w-[560px] mx-auto px-4 pb-8 flex flex-col">
          <div className="text-center mt-4">
            <div className="text-[13px] font-bold uppercase tracking-[0.12em] text-blue">Fotografías grupales</div>
            <h1 className="text-[30px] font-extrabold tracking-tight leading-tight mt-1 break-words">{group.name}</h1>
          </div>
          <div className="grid gap-3.5 mt-6">
            {[1, 2].map((n) => {
              const key = `g:${group.id}:${n}`;
              const p = sync.pending[key];
              const done = p ? p.value : effG.some((x) => x.group_id === group.id && x.shot === n && x.done);
              return <PhotoButton key={n} big label={`FOTO GRUPAL ${n}`} sub={done ? "Completada" : "Marcar completada"} done={done} status={p?.status} disabled={locked} onClick={() => toggleGroupPhoto(n)} />;
            })}
          </div>

          <div className="mt-auto pt-8">
            {finished ? (
              <div className="text-center anim-rise">
                <div className="w-16 h-16 rounded-full bg-green text-white grid place-items-center mx-auto mb-3"><Check size={34} strokeWidth={3} /></div>
                <div className="text-[24px] font-extrabold">Grupo finalizado</div>
                <button className="btn btn-lg btn-green w-full mt-5" onClick={nextGroup}>Continuar con el siguiente grupo <ArrowRight size={21} /></button>
                {!finishedEvent && <button className="btn btn-ghost mt-2" onClick={reopenGroup} disabled={busy}><RotateCcw size={18} /> Reabrir este grupo</button>}
              </div>
            ) : gStats.canFinish ? (
              <div className="text-center anim-rise">
                <div className="inline-flex items-center gap-2 text-green font-extrabold text-[22px] mb-4"><CheckCircle2 size={26} /> Grupo completado</div>
                <button className="btn btn-lg btn-green w-full" onClick={() => setConfirm("finishGroup")} disabled={sync.count > 0}>Finalizar grupo</button>
                {sync.count > 0 && <p className="text-[13px] text-ink-2 mt-2">Esperando a que se guarden los cambios…</p>}
              </div>
            ) : (
              <div className="rounded-2xl bg-amber-soft text-amber p-4">
                <div className="flex items-center gap-2 font-bold mb-1.5"><AlertTriangle size={18} /> Aún no se puede finalizar</div>
                <ul className="text-[14.5px] list-disc pl-5 space-y-0.5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}
          </div>
        </div>
        <Confirm open={confirm === "finishGroup"} busy={busy} title="¿Finalizar el grupo?" text={<>Se marcará <b>{group.name}</b> como completado. Podrás reabrirlo si necesitas corregir algo.</>} confirmLabel="Finalizar grupo" onCancel={() => setConfirm(null)} onConfirm={finishGroup} />
      </div>
    );
  }

  /* ============ Vista 2: fotografía individual ============ */
  const cnt = student ? countOf(student.id) : 0;
  const sState = student ? studentState(student, cnt) : "pending";
  const isAbsent = sState === "absent";
  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <TopBar event={event.name} group={group.name} onBack={() => setView("groups")} onList={() => setListOpen(true)} listLabel="Lista" chip={<SaveChip />} />

      <div className="px-4 max-w-[640px] w-full mx-auto">
        <div className="flex items-center justify-between text-[13px] text-ink-2 mb-1.5 font-medium">
          <span>{gStats.completed}/{gStats.present} alumnas completas</span><span className="tabular-nums font-bold text-ink">{gStats.percent}%</span>
        </div>
        <ProgressBar value={gStats.percent} tone="blue" />
      </div>

      <main className="flex-1 min-h-0 overflow-y-auto px-4 max-w-[640px] w-full mx-auto flex flex-col">
        {locked && (
          <div className="mt-3 rounded-2xl bg-amber-soft text-amber px-4 py-3 text-[14.5px] font-semibold flex items-center gap-2">
            <AlertTriangle size={18} className="shrink-0" /> {finishedEvent ? "Evento finalizado." : "Grupo finalizado."} {!finishedEvent && <button className="underline ml-auto" onClick={reopenGroup}>Reabrir</button>}
          </div>
        )}
        <div className="text-center mt-5">
          <div className="text-[14px] font-semibold text-ink-2">Alumna <b className="text-ink tabular-nums">{idx + 1}</b> de {ordered.length}</div>
          <h1 key={student?.id} className="text-[clamp(30px,8.5vw,46px)] font-extrabold tracking-tight leading-[1.05] mt-2 break-words anim-rise">{student?.full_name ?? "Sin alumnas"}</h1>
          <div className="mt-3 flex justify-center">
            {sState === "done" && <span className="pill pill-green !h-9 !text-[15px]"><Check size={16} strokeWidth={3} /> Fotografiada · 3/3</span>}
            {sState === "progress" && <span className="pill pill-blue !h-9 !text-[15px]">En proceso</span>}
            {sState === "pending" && <span className="pill !h-9 !text-[15px]"><CircleDashed size={16} /> Pendiente</span>}
            {sState === "absent" && <span className="pill pill-amber !h-9 !text-[15px]"><UserX size={16} /> Ausente</span>}
          </div>
        </div>

        {!isAbsent && (
          <div className="mt-4 max-w-[320px] mx-auto w-full">
            <div className="flex justify-between text-[13.5px] font-semibold text-ink-2 mb-1.5"><span>{cnt} de 3 fotos</span><span className="tabular-nums">{Math.round((cnt / 3) * 100)}%</span></div>
            <ProgressBar value={(cnt / 3) * 100} tone={cnt >= 3 ? "green" : "blue"} />
          </div>
        )}

        <div className="grid grid-cols-3 gap-3 mt-6">
          {[1, 2, 3].map((n) => {
            const key = student ? `s:${student.id}:${n}` : "";
            const p = sync.pending[key];
            const done = p ? p.value : !!student && effS.some((x) => x.student_id === student.id && x.pose === n && x.done);
            return <PhotoButton key={n} label="FOTO" num={n} done={done} status={p?.status} disabled={locked || isAbsent || !student} onClick={() => togglePhoto(n)} />;
          })}
        </div>
        {p3(sync.pending, student?.id) && <p className="text-center text-red text-[14px] font-medium mt-3">No se pudo guardar. Toca el botón marcado en rojo para reintentar.</p>}

        <div className="mt-5 mb-4 flex justify-center">
          {isAbsent ? (
            <button className="btn btn-sm btn-soft" onClick={() => setAbsent(false)} disabled={busy || finishedEvent || !!group.finished_at}><UserCheck size={17} /> Quitar ausencia</button>
          ) : (
            <button className="btn btn-sm btn-ghost !text-ink-2" disabled={!student || locked || busy} onClick={() => (cnt > 0 ? setConfirm("absent") : setAbsent(true))}><UserX size={17} /> Marcar ausente</button>
          )}
        </div>
      </main>

      <div className="border-t border-line bg-card/90 backdrop-blur-xl px-4 pt-3 safe-b">
        <div className="max-w-[640px] mx-auto">
          {gStats.individualsComplete && gStats.present > 0 && (
            <button className="btn btn-green w-full mb-2.5 anim-rise" onClick={() => setView("group")}>Todas completas · Fotos grupales <ArrowRight size={19} /></button>
          )}
          <div className="grid grid-cols-[1fr_2fr] gap-3">
            <button className="btn btn-lg btn-gray" aria-label="Alumna anterior" onClick={() => goTo(idx - 1)} disabled={idx === 0}><ChevronLeft size={22} /></button>
            {sState === "done" ? (
              <button className="btn btn-lg btn-green animate-[pulseRing_1.6s_ease-in-out_2]" onClick={goNextPending}>
                {nextPendingIndex() >= 0 ? "Continuar con la siguiente pendiente" : "Ir a fotos grupales"} <ChevronRight size={22} />
              </button>
            ) : (
              <button className="btn btn-lg" onClick={goNext} disabled={idx >= ordered.length - 1}>
                Siguiente alumna <ChevronRight size={22} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Lista rápida */}
      <Sheet open={listOpen} onClose={() => setListOpen(false)} title="Lista de alumnas" size="lg">
        <div className="card p-4 mb-4">
          <div className="grid grid-cols-4 gap-2 text-center">
            <Mini k="Total" v={gStats.total} /><Mini k="Completas" v={gStats.completed} /><Mini k="Pendientes" v={gStats.pendingStudents} /><Mini k="Ausentes" v={gStats.absent} />
          </div>
          <ProgressBar className="mt-3" value={gStats.percent} />
          <div className="text-[13px] text-ink-2 mt-2">{gStats.indivPending} fotografías individuales pendientes · {gStats.percent}% del grupo</div>
        </div>
        <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-3 mb-1" role="group" aria-label="Filtrar alumnas">
          {([["all", "Todas"], ["pending", "Pendientes"], ["progress", "En proceso"], ["done", "Completadas"], ["absent", "Ausentes"]] as const).map(([v, l]) => (
            <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}
              className={cn("h-10 px-4 rounded-full text-[14.5px] font-semibold whitespace-nowrap shrink-0 transition-colors", filter === v ? "bg-blue text-white" : "bg-card text-ink-2 shadow-card")}>{l}</button>
          ))}
        </div>
        <ul className="card divide-y divide-line overflow-hidden">
          {ordered.filter((s) => filter === "all" || studentState(s, countOf(s.id)) === filter).map((s) => {
            const i = ordered.findIndex((x) => x.id === s.id);
            const c = countOf(s.id); const st = studentState(s, c);
            return (
              <li key={s.id}>
                <button onClick={() => { setSid(s.id); setListOpen(false); }} className={cn("w-full flex items-center gap-3 px-4 py-3.5 text-left active:bg-fill", s.id === sid && "bg-blue-soft")}>
                  <span className="w-6 text-[13px] text-ink-3 tabular-nums text-right">{i + 1}</span>
                  <span className="flex-1 min-w-0 text-[17px] font-medium break-words">{s.full_name}</span>
                  <StateChip st={st} c={c} />
                </button>
              </li>
            );
          })}
          {ordered.filter((s) => filter === "all" || studentState(s, countOf(s.id)) === filter).length === 0 && (
            <li className="px-4 py-6 text-center text-ink-2">Ninguna alumna en este filtro.</li>
          )}
        </ul>
        <button className="card w-full mt-4 p-4 flex items-center gap-3 text-left" onClick={() => setAuto(!auto)} aria-pressed={auto}>
          <span className={cn("w-7 h-7 rounded-lg grid place-items-center border-2 transition-colors", auto ? "bg-blue border-blue text-white" : "border-line")}>{auto && <Check size={17} strokeWidth={3} />}</span>
          <span><span className="block font-semibold">Avanzar automáticamente</span><span className="block text-[13.5px] text-ink-2">Pasa a la siguiente pendiente al completar la tercera foto.</span></span>
        </button>
        <button className="btn btn-gray w-full mt-3" onClick={() => { setListOpen(false); setView("groups"); }}><ListChecks size={19} /> Ver todos los grupos</button>
      </Sheet>

      <Confirm open={confirm === "absent"} busy={busy} title="¿Marcar como ausente?"
        text={<><b>{student?.full_name}</b> ya tiene {cnt} fotografía(s) marcada(s). Se conservarán por si llega después, pero dejará de contar en el avance del grupo.</>}
        confirmLabel="Sí, ausente" onCancel={() => setConfirm(null)} onConfirm={() => setAbsent(true)} />
    </div>
  );
}

const p3 = (pending: Record<string, { status: string }>, sid?: string) => !!sid && [1, 2, 3].some((n) => pending[`s:${sid}:${n}`]?.status === "error");

function TopBar({ event, group, onBack, onList, listLabel, chip }: { event: string; group: string; onBack: () => void; onList: () => void; listLabel: string; chip: React.ReactNode }) {
  return (
    <header className="safe-t px-3 pb-2.5 flex items-center gap-1.5 max-w-[720px] w-full mx-auto">
      <button className="icon-btn" onClick={onBack} aria-label="Atrás"><ArrowLeft size={22} /></button>
      <div className="flex-1 min-w-0">
        <div className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-ink-3 truncate">{event}</div>
        <div className="font-bold truncate leading-tight text-[16px]">{group}</div>
      </div>
      {chip}
      <button className="icon-btn blue" onClick={onList} aria-label={listLabel}>{listLabel === "Lista" ? <Users size={22} /> : <ListChecks size={22} />}</button>
    </header>
  );
}

function Mini({ k, v }: { k: string; v: React.ReactNode }) {
  return <div><dd className="font-extrabold text-[22px] tabular-nums leading-tight">{v}</dd><dt className="text-ink-2 text-[12px] leading-tight mt-0.5">{k}</dt></div>;
}

function StateChip({ st, c }: { st: "absent" | "pending" | "progress" | "done"; c: number }) {
  if (st === "absent") return <span className="pill pill-amber shrink-0"><UserX size={14} /> Ausente</span>;
  if (st === "done") return <span className="pill pill-green shrink-0"><Check size={14} strokeWidth={3} /> 3/3</span>;
  if (st === "progress") return <span className="pill pill-blue shrink-0"><span className="w-2 h-2 rounded-full bg-blue" /> {c}/3</span>;
  return <span className="pill shrink-0"><CircleDashed size={14} /> 0/3</span>;
}

function PhotoButton({ label, num, sub, done, status, disabled, big, onClick }: {
  label: string; num?: number; sub?: string; done: boolean; status?: "saving" | "error"; disabled?: boolean; big?: boolean; onClick: () => void;
}) {
  const err = status === "error";
  return (
    <button
      onClick={onClick} disabled={disabled} aria-pressed={done}
      aria-label={`${label}${num ? " " + num : ""}: ${err ? "no guardada, tocar para reintentar" : done ? "completada" : "pendiente"}`}
      className={cn(
        "relative rounded-[24px] border-2 flex items-center justify-center text-center select-none touch-manipulation",
        "transition-[transform,background,border-color,color,box-shadow] duration-200 ease-[var(--ease-out)] active:scale-[0.96] disabled:opacity-45 disabled:pointer-events-none",
        big ? "h-[120px] flex-row gap-4 px-6" : "aspect-[3/4] max-h-[210px] min-h-[150px] flex-col gap-2",
        err ? "bg-red-soft border-red text-red"
          : done ? "bg-green border-green text-white shadow-[0_14px_28px_-14px_rgb(42_157_99/0.8)]" : "bg-card border-line text-ink shadow-card",
        done && status === "saving" && "!bg-[#4cb581] !border-[#4cb581]",
      )}
    >
      <span className={cn("grid place-items-center rounded-full shrink-0", big ? "w-14 h-14" : "w-12 h-12", done ? "bg-white/25" : err ? "bg-red/10" : "bg-fill text-ink-3")}>
        {err ? <AlertTriangle size={26} /> : done ? <Check size={28} strokeWidth={3.2} className="anim-pop" /> : <Camera size={24} />}
      </span>
      <span className={cn(big ? "text-left" : "")}>
        <span className={cn("block font-bold tracking-[0.06em]", big ? "text-[17px]" : "text-[11.5px]", done ? "text-white/85" : err ? "text-red" : "text-ink-2")}>{label}</span>
        {num != null && <span className="block text-[44px] leading-none font-extrabold tabular-nums mt-0.5">{num}</span>}
        {sub && <span className={cn("block text-[14px] font-medium mt-0.5", done ? "text-white/85" : err ? "text-red" : "text-ink-3")}>{err ? "No guardada · reintentar" : sub}</span>}
        {err && num != null && <span className="block text-[11.5px] font-semibold mt-1">Reintentar</span>}
      </span>
      {status === "saving" && <span className="absolute top-2.5 right-2.5"><Spinner size={16} /></span>}
    </button>
  );
}
