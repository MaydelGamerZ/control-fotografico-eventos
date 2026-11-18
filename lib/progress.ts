export type EventStatus = "draft" | "open" | "closed" | "in_progress" | "finished";
export type EventRow = {
  id: string; name: string; academy: string; event_date: string; event_time: string | null;
  timezone: string; registration_deadline: string; status: EventStatus; finished_at: string | null; created_at: string;
};
export type Group = {
  id: string; event_id: string; access_id: string | null; name: string; folio: string; position: number;
  finished_at: string | null; created_at: string;
};
export type Access = {
  id: string; event_id: string; token: string; label: string | null; status: "active" | "revoked"; created_at: string; revoked_at: string | null;
};
export type Student = { id: string; group_id: string; full_name: string; position: number; attendance: "present" | "absent" };
export type SPhoto = { student_id: string; pose: number; done: boolean };
export type GPhoto = { group_id: string; shot: number; done: boolean };

export type StudentState = "absent" | "pending" | "progress" | "done";
export const STUDENT_LABEL: Record<StudentState, string> = {
  pending: "Pendiente", progress: "En proceso", done: "Fotografiada", absent: "Ausente",
};
export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: "Borrador", open: "Inscripciones abiertas", closed: "Inscripciones cerradas", in_progress: "Sesión en curso", finished: "Finalizado",
};

export function registrationOpen(e: Pick<EventRow, "status" | "registration_deadline">) {
  return e.status === "open" && Date.now() < new Date(e.registration_deadline).getTime();
}
/** Estado mostrado: una fecha límite vencida equivale a "cerradas". */
export function effectiveStatus(e: EventRow): EventStatus {
  if (e.status === "open" && Date.now() >= new Date(e.registration_deadline).getTime()) return "closed";
  return e.status;
}

export function studentCount(photos: SPhoto[], studentId: string) {
  return photos.filter((p) => p.student_id === studentId && p.done).length;
}
export function studentState(s: Student, count: number): StudentState {
  if (s.attendance === "absent") return "absent";
  if (count >= 3) return "done";
  return count > 0 ? "progress" : "pending";
}

export type GroupStats = {
  total: number; present: number; absent: number; completed: number; pendingStudents: number;
  indivDone: number; indivRequired: number; indivPending: number;
  groupDone: number; groupPending: number; done: number; required: number; percent: number;
  status: "pending" | "in_progress" | "completed"; individualsComplete: boolean; canFinish: boolean;
};
export function groupStats(g: Group, students: Student[], sphotos: SPhoto[], gphotos: GPhoto[]): GroupStats {
  const mine = students.filter((s) => s.group_id === g.id);
  const present = mine.filter((s) => s.attendance === "present");
  const counts = new Map<string, number>();
  sphotos.forEach((p) => p.done && counts.set(p.student_id, (counts.get(p.student_id) ?? 0) + 1));
  const indivDone = present.reduce((a, s) => a + Math.min(3, counts.get(s.id) ?? 0), 0);
  const completed = present.filter((s) => (counts.get(s.id) ?? 0) >= 3).length;
  const groupDone = gphotos.filter((p) => p.group_id === g.id && p.done).length;
  const indivRequired = present.length * 3;
  const required = indivRequired + 2;
  const done = indivDone + groupDone;
  const anyStudentPhoto = mine.some((s) => (counts.get(s.id) ?? 0) > 0);
  const individualsComplete = completed === present.length;
  return {
    total: mine.length, present: present.length, absent: mine.length - present.length, completed,
    pendingStudents: present.length - completed,
    indivDone, indivRequired, indivPending: indivRequired - indivDone,
    groupDone, groupPending: 2 - groupDone, done, required,
    percent: g.finished_at ? 100 : Math.round((done / required) * 100),
    status: g.finished_at ? "completed" : anyStudentPhoto || groupDone > 0 || mine.some((s) => s.attendance === "absent") ? "in_progress" : "pending",
    individualsComplete, canFinish: individualsComplete && groupDone === 2,
  };
}

export function eventStats(groups: Group[], students: Student[], sphotos: SPhoto[], gphotos: GPhoto[]) {
  const per = groups.map((g) => groupStats(g, students, sphotos, gphotos));
  const sum = (f: (s: GroupStats) => number) => per.reduce((a, s) => a + f(s), 0);
  const done = sum((s) => s.done), required = sum((s) => s.required);
  const finished = groups.length > 0 && groups.every((g) => g.finished_at);
  return {
    groups: groups.length,
    groupsCompleted: groups.filter((g) => g.finished_at).length,
    groupsPending: per.filter((s) => s.status === "pending").length,
    groupsNotFinished: groups.filter((g) => !g.finished_at).length,
    students: students.length,
    groupsInProgress: per.filter((s, i) => s.status === "in_progress" && !groups[i].finished_at).length,
    studentsCompleted: sum((s) => s.completed),
    studentsPending: sum((s) => s.pendingStudents),
    studentsAbsent: sum((s) => s.absent),
    indivDone: sum((s) => s.indivDone),
    indivPending: sum((s) => s.indivPending),
    groupPhotosDone: sum((s) => s.groupDone),
    groupPhotosPending: sum((s) => s.groupPending),
    percent: finished ? 100 : required ? Math.round((done / required) * 100) : 0,
    allFinished: finished,
    per,
  };
}
