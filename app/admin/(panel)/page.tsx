"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, CalendarDays, Camera, CheckCircle2, ChevronRight, Plus, UsersRound } from "lucide-react";
import { useEvents } from "@/lib/useEvents";
import { useEventData } from "@/lib/useEventData";
import { effectiveStatus, eventStats } from "@/lib/progress";
import { fmtDate } from "@/lib/dates";
import { EventCard } from "@/components/EventCard";
import { Empty, ErrorBox, ProgressBar, StatusBadge } from "@/components/ui";

export default function Dashboard() {
  const { events, error, reload } = useEvents();
  const [selected, setSelected] = useState<string>("");

  const count = (f: (s: string) => boolean) => (events ?? []).filter((e) => f(effectiveStatus(e))).length;
  const stats = [
    { label: "Eventos creados", value: events?.length ?? 0, icon: CalendarDays, tone: "bg-blue-soft text-blue" },
    { label: "Próximos", value: count((s) => s === "draft" || s === "open" || s === "closed"), icon: CalendarClock, tone: "bg-amber-soft text-amber" },
    { label: "En curso", value: count((s) => s === "in_progress"), icon: Camera, tone: "bg-blue-soft text-blue" },
    { label: "Finalizados", value: count((s) => s === "finished"), icon: CheckCircle2, tone: "bg-green-soft text-green" },
  ];
  const upcoming = useMemo(
    () => (events ?? []).filter((e) => effectiveStatus(e) !== "finished").sort((a, b) => a.event_date.localeCompare(b.event_date)),
    [events],
  );

  // Evento seleccionado por defecto: el que está en curso, o el próximo
  useEffect(() => {
    if (!events || selected) return;
    const pick = events.find((e) => effectiveStatus(e) === "in_progress") ?? upcoming[0] ?? events[0];
    if (pick) setSelected(pick.id);
  }, [events, upcoming, selected]);
  const selectedEvent = events?.find((e) => e.id === selected);

  return (
    <>
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-[34px] font-extrabold tracking-tight leading-none">Panel</h1>
          <p className="text-ink-2 mt-2">Resumen de tus eventos fotográficos.</p>
        </div>
        <Link href="/admin/eventos/nuevo" className="btn hidden sm:inline-flex"><Plus size={20} /> Crear evento</Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        {stats.map((s, i) => (
          <div key={s.label} className="card p-4 anim-rise" style={{ ["--i" as string]: i }}>
            <div className={`w-9 h-9 rounded-xl grid place-items-center mb-3 ${s.tone}`}><s.icon size={19} /></div>
            <div className="text-[34px] font-extrabold tracking-tight leading-none tabular-nums">{events ? s.value : "–"}</div>
            <div className="text-ink-2 text-[14px] mt-1.5 font-medium">{s.label}</div>
          </div>
        ))}
      </div>

      {error && <ErrorBox message={error} onRetry={reload} />}

      {events && events.length > 0 && (
        <section className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-[20px] font-bold tracking-tight">Evento seleccionado</h2>
            <label className="sr-only" htmlFor="evsel">Elegir evento</label>
            <select id="evsel" className="input !h-11 !w-auto !text-[15px] !pr-9 max-w-full" value={selected} onChange={(e) => setSelected(e.target.value)}>
              {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          {selectedEvent && <SelectedSummary key={selectedEvent.id} id={selectedEvent.id} />}
        </section>
      )}

      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[20px] font-bold tracking-tight">Eventos próximos</h2>
        <Link href="/admin/eventos" className="text-blue font-semibold text-[15px]">Ver todos</Link>
      </div>
      {events === null && !error ? (
        <div className="grid md:grid-cols-2 gap-4">{[0, 1].map((i) => <div key={i} className="skeleton h-[210px]" />)}</div>
      ) : upcoming.length === 0 ? (
        <Empty icon={<CalendarDays size={26} />} title="Aún no hay eventos próximos">
          Crea tu primer evento y después genera los accesos para las maestras.
          <div className="mt-5"><Link href="/admin/eventos/nuevo" className="btn"><Plus size={20} /> Crear evento</Link></div>
        </Empty>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">{upcoming.map((e, i) => <EventCard key={e.id} ev={e} index={i} onChanged={reload} />)}</div>
      )}
    </>
  );
}

function SelectedSummary({ id }: { id: string }) {
  const { event, groups, students, sphotos, gphotos, loading } = useEventData(id);
  const st = useMemo(() => eventStats(groups, students, sphotos, gphotos), [groups, students, sphotos, gphotos]);
  if (loading || !event) return <div className="skeleton h-[170px]" />;
  return (
    <Link href={`/admin/eventos/${id}`} className="card p-5 block group">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-ink-3">{event.academy} · {fmtDate(event.event_date, { day: "numeric", month: "short", year: "numeric" })}</div>
          <div className="mt-1"><StatusBadge status={effectiveStatus(event)} /></div>
        </div>
        <ChevronRight className="text-ink-3 shrink-0 transition-transform group-hover:translate-x-0.5" size={20} />
      </div>
      <div className="grid grid-cols-3 gap-4 mt-4">
        <div><div className="text-[28px] font-extrabold tabular-nums leading-none">{st.groups}</div><div className="text-ink-2 text-[13px] mt-1 inline-flex items-center gap-1"><UsersRound size={13} /> Grupos</div></div>
        <div><div className="text-[28px] font-extrabold tabular-nums leading-none">{st.students}</div><div className="text-ink-2 text-[13px] mt-1">Alumnas</div></div>
        <div><div className="text-[28px] font-extrabold tabular-nums leading-none text-blue">{st.percent}%</div><div className="text-ink-2 text-[13px] mt-1">Progreso</div></div>
      </div>
      <ProgressBar className="mt-4 !h-2.5" value={st.percent} tone={st.percent === 100 ? "green" : "blue"} />
    </Link>
  );
}
