"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, errMsg } from "./supabase";
import type { Access, EventRow, GPhoto, Group, SPhoto, Student } from "./progress";

async function fetchAll<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export function useEventData(eventId: string) {
  const [event, setEvent] = useState<EventRow | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [accesses, setAccesses] = useState<Access[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sphotos, setSphotos] = useState<SPhoto[]>([]);
  const [gphotos, setGphotos] = useState<GPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    try {
      const ev = await supabase.from("events").select("*").eq("id", eventId).maybeSingle();
      if (ev.error) throw ev.error;
      if (!ev.data) { setNotFound(true); setLoading(false); return; }
      const [ac, g, s, sp, gp] = await Promise.all([
        fetchAll<Access>((a, b) => supabase.from("teacher_accesses").select("*").eq("event_id", eventId).order("created_at").range(a, b)),
        fetchAll<Group>((a, b) => supabase.from("groups").select("*").eq("event_id", eventId).order("position").order("created_at").range(a, b)),
        fetchAll<Student>((a, b) => supabase.from("students").select("id,group_id,full_name,position,attendance,groups!inner(event_id)").eq("groups.event_id", eventId).order("position").range(a, b)),
        fetchAll<SPhoto>((a, b) => supabase.from("student_photos").select("student_id,pose,done,students!inner(groups!inner(event_id))").eq("students.groups.event_id", eventId).range(a, b)),
        fetchAll<GPhoto>((a, b) => supabase.from("group_photos").select("group_id,shot,done,groups!inner(event_id)").eq("groups.event_id", eventId).range(a, b)),
      ]);
      setEvent(ev.data as EventRow);
      setAccesses(ac);
      setGroups(g);
      setStudents(s.map(({ id, group_id, full_name, position, attendance }) => ({ id, group_id, full_name, position, attendance })));
      setSphotos(sp.map(({ student_id, pose, done }) => ({ student_id, pose, done })));
      setGphotos(gp.map(({ group_id, shot, done }) => ({ group_id, shot, done })));
      setError("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    load();
    const refresh = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); };
    const ch = supabase.channel(`event-${eventId}`);
    for (const table of ["events", "teacher_accesses", "groups", "students", "student_photos", "group_photos"]) {
      ch.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    ch.subscribe();
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", load);
    const poll = setInterval(load, 20000); // respaldo si el canal en vivo se cae
    return () => {
      supabase.removeChannel(ch); clearInterval(poll); clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", load);
    };
  }, [eventId, load]);

  // Parches locales tras confirmar un guardado (evita parpadeos hasta el siguiente refresco)
  const patch = {
    studentPhoto: (student_id: string, pose: number, done: boolean) =>
      setSphotos((p) => [...p.filter((x) => !(x.student_id === student_id && x.pose === pose)), { student_id, pose, done }]),
    groupPhoto: (group_id: string, shot: number, done: boolean) =>
      setGphotos((p) => [...p.filter((x) => !(x.group_id === group_id && x.shot === shot)), { group_id, shot, done }]),
    attendance: (id: string, absent: boolean) =>
      setStudents((p) => p.map((s) => (s.id === id ? { ...s, attendance: absent ? "absent" : "present" } : s))),
    groupFinished: (id: string, finished: boolean) =>
      setGroups((p) => p.map((g) => (g.id === id ? { ...g, finished_at: finished ? new Date().toISOString() : null } : g))),
  };

  return { event, accesses, groups, students, sphotos, gphotos, loading, error, notFound, reload: load, patch };
}
