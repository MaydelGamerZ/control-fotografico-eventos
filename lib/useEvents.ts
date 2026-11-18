"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase, errMsg } from "./supabase";
import type { EventRow } from "./progress";

export type EventWithCounts = EventRow & { groupCount: number; studentCount: number };

export function useEvents() {
  const [events, setEvents] = useState<EventWithCounts[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("events")
      .select("*, groups(id, students(count))")
      .order("event_date", { ascending: false });
    if (error) { setError(errMsg(error)); return; }
    setError("");
    setEvents(
      (data as unknown as (EventRow & { groups: { id: string; students: { count: number }[] }[] })[]).map(({ groups, ...e }) => ({
        ...e,
        groupCount: groups.length,
        studentCount: groups.reduce((a, g) => a + (g.students?.[0]?.count ?? 0), 0),
      })),
    );
  }, []);

  useEffect(() => {
    load();
    const ch = supabase.channel("events-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "groups" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "students" }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  return { events, error, reload: load };
}
