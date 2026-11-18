"use client";
import Link from "next/link";
import { CalendarDays, ChevronRight, Users, UsersRound } from "lucide-react";
import { effectiveStatus } from "@/lib/progress";
import { fmtDate, fmtDateTime } from "@/lib/dates";
import type { EventWithCounts } from "@/lib/useEvents";
import { StatusBadge } from "./ui";
import { DeleteEventButton, EventQuickActions } from "./EventActions";

export function EventCard({ ev, index = 0, onChanged }: { ev: EventWithCounts; index?: number; onChanged?: () => void }) {
  return (
    <article className="card p-5 anim-rise" style={{ ["--i" as string]: Math.min(index, 8) }}>
      <Link href={`/admin/eventos/${ev.id}`} className="block group">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-ink-3 truncate">{ev.academy}</div>
            <h3 className="text-[20px] font-bold tracking-tight leading-tight mt-0.5 break-words">{ev.name}</h3>
          </div>
          <ChevronRight className="text-ink-3 shrink-0 mt-1 transition-transform group-hover:translate-x-0.5" size={20} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3.5 text-[14.5px] text-ink-2">
          <span className="inline-flex items-center gap-1.5"><CalendarDays size={16} className="text-blue" />{fmtDate(ev.event_date, { day: "numeric", month: "short", year: "numeric" })}</span>
          <span className="inline-flex items-center gap-1.5"><UsersRound size={16} className="text-blue" />{ev.groupCount} {ev.groupCount === 1 ? "grupo" : "grupos"}</span>
          <span className="inline-flex items-center gap-1.5"><Users size={16} className="text-blue" />{ev.studentCount} {ev.studentCount === 1 ? "alumna" : "alumnas"}</span>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <StatusBadge status={effectiveStatus(ev)} />
          <span className="text-[13px] text-ink-3">Límite: {fmtDateTime(ev.registration_deadline)}</span>
        </div>
      </Link>
      <div className="mt-4 pt-4 border-t border-line flex items-center justify-between gap-2">
        <EventQuickActions ev={ev} onChanged={onChanged} />
        <DeleteEventButton ev={ev} groups={ev.groupCount} students={ev.studentCount} onDeleted={() => onChanged?.()} compact />
      </div>
    </article>
  );
}
