"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { supabase, errMsg } from "@/lib/supabase";
import { addDays, fmtDateTime, isoToLocal, localToISO, todayLocal } from "@/lib/dates";
import type { EventRow } from "@/lib/progress";
import { ErrorBox, Spinner, cn, useToast } from "./ui";

type Mode = "1" | "2" | "manual";

export function EventForm({ event }: { event?: EventRow }) {
  const router = useRouter();
  const toast = useToast();
  const init = event ? isoToLocal(event.registration_deadline) : null;
  const initMode: Mode = event && init
    ? (init.date === addDays(event.event_date, -1) && init.time === "23:59" ? "1" : init.date === addDays(event.event_date, -2) && init.time === "23:59" ? "2" : "manual")
    : "1";

  const [name, setName] = useState(event?.name ?? "");
  const [academy, setAcademy] = useState(event?.academy ?? "");
  const [date, setDate] = useState(event?.event_date ?? "");
  const [time, setTime] = useState(event?.event_time?.slice(0, 5) ?? "");
  const [mode, setMode] = useState<Mode>(initMode);
  const [mDate, setMDate] = useState(init?.date ?? "");
  const [mTime, setMTime] = useState(init?.time ?? "23:59");
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [touched, setTouched] = useState(false);

  const deadlineLocal = !date ? null
    : mode === "manual" ? (mDate ? { date: mDate, time: mTime || "23:59" } : null)
    : { date: addDays(date, -Number(mode)), time: "23:59" };
  const deadlineISO = deadlineLocal ? localToISO(deadlineLocal.date, deadlineLocal.time) : null;
  const valid = name.trim().length >= 2 && academy.trim().length >= 2 && !!date && !!deadlineISO;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!valid || busy || !deadlineISO) return;
    setBusy(true); setErr("");
    try {
      if (event) {
        const { error } = await supabase.from("events").update({
          name: name.trim(), academy: academy.trim(), event_date: date, event_time: time || null, registration_deadline: deadlineISO,
        }).eq("id", event.id);
        if (error) throw error;
        toast("Evento actualizado");
        router.push(`/admin/eventos/${event.id}`);
      } else {
        const { data, error } = await supabase.rpc("admin_create_event", {
          p_name: name.trim(), p_academy: academy.trim(), p_date: date, p_time: time || null,
          p_deadline: deadlineISO, p_status: publish ? "open" : "draft",
        });
        if (error) throw error;
        toast("Evento creado");
        router.push(`/admin/eventos/${data as string}`);
      }
    } catch (e) {
      setErr(errMsg(e)); setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="card p-5 space-y-5">
        <div>
          <label className="label" htmlFor="ename">Nombre del evento</label>
          <input id="ename" className={cn("input", touched && name.trim().length < 2 && "invalid")} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Festival de Primavera 2026" maxLength={120} />
        </div>
        <div>
          <label className="label" htmlFor="eacad">Academia de baile</label>
          <input id="eacad" className={cn("input", touched && academy.trim().length < 2 && "invalid")} value={academy} onChange={(e) => setAcademy(e.target.value)} placeholder="Ej. Academia Danza Viva" maxLength={120} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="edate">Fecha</label>
            <input id="edate" type="date" className={cn("input", touched && !date && "invalid")} value={date} onChange={(e) => setDate(e.target.value)} min={event ? undefined : todayLocal()} />
          </div>
          <div>
            <label className="label" htmlFor="etime">Hora <span className="font-normal text-ink-3">(opcional)</span></label>
            <input id="etime" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="label">Fecha límite para registros y modificaciones</div>
        <div className="grid grid-cols-3 gap-1 bg-fill rounded-2xl p-1" role="group" aria-label="Fecha límite">
          {([["1", "1 día antes"], ["2", "2 días antes"], ["manual", "Manual"]] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)}
              className={cn("h-11 rounded-xl text-[14.5px] font-semibold transition-all", mode === v ? "bg-card text-ink shadow-sm" : "text-ink-2")}>{l}</button>
          ))}
        </div>
        {mode === "manual" && (
          <div className="grid grid-cols-2 gap-3 mt-4">
            <div><label className="label" htmlFor="mdate">Día</label>
              <input id="mdate" type="date" className={cn("input", touched && !mDate && "invalid")} value={mDate} onChange={(e) => setMDate(e.target.value)} /></div>
            <div><label className="label" htmlFor="mtime">Hora</label>
              <input id="mtime" type="time" className="input" value={mTime} onChange={(e) => setMTime(e.target.value)} /></div>
          </div>
        )}
        <p className="text-[14px] text-ink-2 mt-3.5 leading-snug">
          {deadlineISO ? <>Los registros se cerrarán el <b className="text-ink">{fmtDateTime(deadlineISO)}</b> (hora de Mazatlán).</> : "Elige la fecha del evento para calcular el límite."}
        </p>
      </div>

      {!event && (
        <button type="button" onClick={() => setPublish(!publish)} aria-pressed={publish}
          className="card p-4 w-full flex items-center gap-3.5 text-left">
          <span className={cn("w-7 h-7 rounded-lg grid place-items-center border-2 transition-colors", publish ? "bg-blue border-blue text-white" : "border-line")}>{publish && <Check size={17} strokeWidth={3} />}</span>
          <span><span className="block font-semibold">Abrir inscripciones al guardar</span>
            <span className="block text-[14px] text-ink-2">Si lo desmarcas, el evento queda como borrador.</span></span>
        </button>
      )}

      {err && <ErrorBox message={err} />}
      <button className="btn btn-lg w-full" disabled={busy}>{busy ? <Spinner /> : event ? "Guardar cambios" : "Crear evento"}</button>
    </form>
  );
}
