"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Camera, CalendarDays, CheckCircle2, Clock, Flag, KeyRound, Plus, Search, UsersRound } from "lucide-react";
import { supabase, errMsg } from "@/lib/supabase";
import { effectiveStatus, eventStats } from "@/lib/progress";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/dates";
import { useEventData } from "@/lib/useEventData";
import { AddGroupSheet, GroupSheet, GroupStatusPill, norm } from "@/components/GroupSheet";
import { DeleteEventButton, EventQuickActions, useEventActions } from "@/components/EventActions";
import { Confirm, Empty, ErrorBox, PageLoader, ProgressBar, StatusBadge, cn, useToast } from "@/components/ui";

export default function EventoDetalle() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { event, accesses, groups, students, sphotos, gphotos, loading, error, notFound, reload } = useEventData(id);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<null | "start" | "finish" | "reopen">(null);
  const [busy, setBusy] = useState(false);

  const stats = useMemo(() => eventStats(groups, students, sphotos, gphotos), [groups, students, sphotos, gphotos]);
  const actions = useEventActions(event ?? ({ id, registration_deadline: new Date().toISOString(), status: "draft" } as never), reload);

  if (loading) return <PageLoader />;
  if (notFound || !event) return <ErrorBox message="Evento no encontrado." />;

  const eff = effectiveStatus(event);
  const registrationOpen = eff === "open";
  const n = norm(q.trim());
  const visible = groups.map((g, i) => ({ g, i, s: stats.per[i] })).filter(({ g }) => {
    if (!n) return true;
    if (norm(g.name).includes(n) || norm(g.folio).includes(n)) return true;
    return students.some((s) => s.group_id === g.id && norm(s.full_name).includes(n));
  });
  const matchOf = (gid: string) => (n ? students.find((s) => s.group_id === gid && norm(s.full_name).includes(n))?.full_name : undefined);
  const open = groups.find((g) => g.id === openId) ?? null;
  const activeAccesses = accesses.filter((a) => a.status === "active").length;

  const move = async (gid: string, dir: -1 | 1) => {
    const ids = groups.map((g) => g.id);
    const i = ids.indexOf(gid), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const { error } = await supabase.rpc("admin_reorder_groups", { p_event: id, p_ids: ids });
    if (error) toast(errMsg(error), "error"); else reload();
  };

  const setStatus = async (status: "in_progress" | "finished") => {
    setBusy(true);
    const ok = await actions.setStatus(status);
    setBusy(false); setConfirm(null);
    if (!ok) return;
    if (status === "in_progress") router.push(`/admin/eventos/${id}/sesion`);
    else toast("Evento finalizado");
  };

  const sessionCta = () => {
    if (eff === "in_progress") return <Link href={`/admin/eventos/${id}/sesion`} className="btn btn-lg w-full"><Camera size={22} /> Continuar sesión fotográfica</Link>;
    if (eff === "finished") return <button className="btn btn-gray w-full" onClick={() => setConfirm("reopen")}>Reabrir sesión fotográfica</button>;
    return <button className="btn btn-lg w-full" disabled={groups.length === 0} onClick={() => setConfirm("start")}><Camera size={22} /> Iniciar sesión fotográfica</button>;
  };

  return (
    <>
      <Link href="/admin/eventos" className="inline-flex items-center gap-1.5 text-blue font-semibold mb-4"><ArrowLeft size={18} /> Eventos</Link>

      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5 mb-6">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-ink-3">{event.academy}</div>
          <h1 className="text-[32px] font-extrabold tracking-tight leading-tight break-words">{event.name}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3 text-ink-2 text-[15px]">
            <StatusBadge status={eff} />
            <span className="inline-flex items-center gap-1.5"><CalendarDays size={16} className="text-blue" />{fmtDate(event.event_date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
            {event.event_time && <span className="inline-flex items-center gap-1.5"><Clock size={16} className="text-blue" />{fmtTime(event.event_time)}</span>}
          </div>
        </div>
        <div className="lg:w-[340px] shrink-0">{sessionCta()}</div>
      </div>

      <section className="card p-5 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="label !ml-0 !mb-1">Fecha y hora límite para modificar registros</div>
            <div className="text-[19px] font-bold tracking-tight">{fmtDateTime(event.registration_deadline)}</div>
            <div className={cn("text-[14px] font-medium mt-0.5", registrationOpen ? "text-green" : "text-amber")}>
              {registrationOpen ? "Las maestras pueden registrar y editar" : eff === "draft" ? "Borrador: las maestras aún no pueden registrar" : "Registros cerrados para las maestras"}
            </div>
          </div>
          <Link href={`/admin/eventos/${id}/accesos`} className="card !shadow-none border border-line px-4 py-3 flex items-center gap-3 hover:bg-fill/60 transition-colors">
            <span className="w-10 h-10 rounded-xl bg-blue-soft text-blue grid place-items-center"><KeyRound size={20} /></span>
            <span><span className="block font-bold leading-tight">Accesos de maestras</span>
              <span className="block text-[13px] text-ink-2">{activeAccesses} activo{activeAccesses === 1 ? "" : "s"}{accesses.length - activeAccesses > 0 ? ` · ${accesses.length - activeAccesses} revocado${accesses.length - activeAccesses === 1 ? "" : "s"}` : ""}</span></span>
          </Link>
        </div>
        <div className="mt-4 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
          <EventQuickActions ev={event} onChanged={reload} />
          <DeleteEventButton ev={event} groups={stats.groups} students={stats.students} onDeleted={() => router.replace("/admin/eventos")} />
        </div>
      </section>

      {error && <div className="mb-4"><ErrorBox message={error} onRetry={reload} /></div>}

      <section className="card p-5 mb-6">
        <div className="flex items-center justify-between mb-3"><h2 className="font-bold text-[17px]">Progreso fotográfico</h2><span className="font-bold tabular-nums text-blue text-[20px]">{stats.percent}%</span></div>
        <ProgressBar value={stats.percent} tone={stats.percent === 100 ? "green" : "blue"} className="!h-3" />
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-4 mt-5">
          <Mini k="Total de grupos" v={stats.groups} />
          <Mini k="Grupos pendientes" v={stats.groupsPending} />
          <Mini k="Grupos en proceso" v={stats.groupsInProgress} />
          <Mini k="Grupos completados" v={stats.groupsCompleted} tone="green" />
          <Mini k="Total de alumnas" v={stats.students} />
          <Mini k="Fotografiadas" v={stats.studentsCompleted} tone="green" />
          <Mini k="Pendientes" v={stats.studentsPending} />
          <Mini k="Ausentes" v={stats.studentsAbsent} />
          <Mini k="Fotos indiv. realizadas" v={stats.indivDone} tone="green" />
          <Mini k="Fotos indiv. pendientes" v={stats.indivPending} />
          <Mini k="Fotos grupales realizadas" v={stats.groupPhotosDone} tone="green" />
          <Mini k="Fotos grupales pendientes" v={stats.groupPhotosPending} />
        </dl>
        {eff === "in_progress" && (
          <button className="btn btn-green w-full mt-5" disabled={!stats.allFinished} onClick={() => setConfirm("finish")}>
            <Flag size={19} /> {stats.groups === 0 ? "El evento no tiene grupos" : stats.allFinished ? "Finalizar evento" : `Faltan ${stats.groupsNotFinished} grupo(s) por finalizar`}
          </button>
        )}
      </section>

      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-[22px] font-bold tracking-tight">Grupos</h2>
        <button className="btn btn-sm btn-soft" onClick={() => setAdding(true)}><Plus size={18} /> Agregar grupo</button>
      </div>
      <div className="relative mb-4">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
        <label className="sr-only" htmlFor="gq">Buscar grupos o alumnas</label>
        <input id="gq" type="search" className="input !pl-11" placeholder="Buscar grupo, folio o alumna" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {groups.length === 0 ? (
        <Empty icon={<UsersRound size={26} />} title="Aún no hay grupos">Genera un acceso para las maestras o agrega un grupo manualmente.</Empty>
      ) : visible.length === 0 ? (
        <Empty icon={<Search size={26} />} title="Sin resultados">Prueba con otro nombre.</Empty>
      ) : (
        <div className="grid md:grid-cols-2 gap-3.5">
          {visible.map(({ g, i, s }, k) => (
            <div key={g.id} className="card flex items-stretch anim-rise" style={{ ["--i" as string]: Math.min(k, 8) }}>
              <button onClick={() => setOpenId(g.id)} className="flex-1 min-w-0 text-left p-4 pr-2 rounded-l-[22px] hover:bg-fill/50 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[18px] font-bold tracking-tight break-words">{g.name}</h3>
                  <GroupStatusPill status={s.status} />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2.5 text-[13.5px] text-ink-2">
                  <span className="font-semibold text-ink">{s.total} {s.total === 1 ? "alumna" : "alumnas"}</span>
                  <span className="font-mono tracking-wide">{g.folio}</span>
                  <span>{fmtDate(g.created_at.slice(0, 10), { day: "numeric", month: "short" })}</span>
                </div>
                <div className="mt-2"><span className={cn("pill", registrationOpen ? "pill-green" : "pill-amber")}>{registrationOpen ? "Registro abierto" : "Registro cerrado"}</span></div>
                {matchOf(g.id) && <div className="text-blue font-semibold text-[13.5px] mt-2">Alumna: {matchOf(g.id)}</div>}
                {(eff === "in_progress" || s.done > 0) && <ProgressBar className="mt-3 !h-1.5" value={s.percent} tone={s.status === "completed" ? "green" : "blue"} />}
              </button>
              <div className={cn("flex flex-col justify-center pr-1.5", !!q && "opacity-30 pointer-events-none")}>
                <button className="icon-btn !w-9 !h-9" onClick={() => move(g.id, -1)} disabled={i === 0} aria-label="Subir grupo"><ArrowUp size={17} /></button>
                <button className="icon-btn !w-9 !h-9" onClick={() => move(g.id, 1)} disabled={i === groups.length - 1} aria-label="Bajar grupo"><ArrowDown size={17} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <GroupSheet group={open} students={students.filter((s) => s.group_id === open.id)} sphotos={sphotos} gphotos={gphotos} accesses={accesses} onClose={() => setOpenId(null)} onChanged={reload} />
      )}
      <AddGroupSheet open={adding} eventId={id} onClose={() => setAdding(false)} onDone={reload} />

      <Confirm open={confirm === "start"} busy={busy} title="Iniciar sesión fotográfica"
        text="Se cerrarán los registros de las maestras y empezarás a marcar fotografías. Podrás seguir corrigiendo grupos como administrador."
        confirmLabel="Iniciar" onCancel={() => setConfirm(null)} onConfirm={() => setStatus("in_progress")} />
      <Confirm open={confirm === "finish"} busy={busy} title="¿Finalizar el evento?"
        text="Todos los grupos están completos. Se conservará toda la información para consultas posteriores."
        confirmLabel="Finalizar evento" onCancel={() => setConfirm(null)} onConfirm={() => setStatus("finished")} />
      <Confirm open={confirm === "reopen"} busy={busy} title="¿Reabrir la sesión?"
        text="El evento volverá a estar en curso. No se pierde ninguna información."
        confirmLabel="Reabrir" onCancel={() => setConfirm(null)} onConfirm={async () => { setBusy(true); const ok = await actions.setStatus("in_progress"); setBusy(false); setConfirm(null); if (ok) toast("Sesión reabierta"); }} />
      {eff === "finished" && <p className="flex items-center justify-center gap-2 text-green font-semibold mt-8"><CheckCircle2 size={18} /> Evento finalizado el {event.finished_at ? fmtDateTime(event.finished_at) : ""}</p>}
    </>
  );
}

function Mini({ k, v, tone }: { k: string; v: number; tone?: "green" }) {
  return <div><dd className={cn("font-extrabold text-[26px] tabular-nums leading-none", tone === "green" && "text-green")}>{v}</dd><dt className="text-ink-2 text-[13px] mt-1">{k}</dt></div>;
}
