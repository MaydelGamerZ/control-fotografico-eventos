"use client";
import Link from "next/link";
import { CalendarDays, Plus } from "lucide-react";
import { useEvents } from "@/lib/useEvents";
import { EventCard } from "@/components/EventCard";
import { Empty, ErrorBox } from "@/components/ui";

export default function Eventos() {
  const { events, error, reload } = useEvents();
  return (
    <>
      <div className="flex items-end justify-between gap-4 mb-6">
        <h1 className="text-[34px] font-extrabold tracking-tight leading-none">Eventos</h1>
        <Link href="/admin/eventos/nuevo" className="btn btn-sm"><Plus size={18} /> Crear evento</Link>
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {events === null && !error ? (
        <div className="grid md:grid-cols-2 gap-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-[210px]" />)}</div>
      ) : events && events.length === 0 ? (
        <Empty icon={<CalendarDays size={26} />} title="Sin eventos">Crea un evento para empezar a recibir registros.</Empty>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">{events?.map((e, i) => <EventCard key={e.id} ev={e} index={i} onChanged={reload} />)}</div>
      )}
    </>
  );
}
