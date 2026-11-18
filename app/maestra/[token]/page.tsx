"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, ChevronRight, Clock, Plus, UsersRound } from "lucide-react";
import { supabase, errCode, errMsg } from "@/lib/supabase";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/dates";
import { ClosedBanner, MaestraShell, StatusScreen } from "@/components/MaestraShell";
import { ErrorBox, PageLoader, Sheet, Spinner, cn, useToast } from "@/components/ui";

type Workspace = {
  event_name: string; academy: string; event_date: string; event_time: string | null; deadline: string; is_open: boolean;
  groups: { id: string; name: string; folio: string; students: number }[];
};

export default function PanelMaestra() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const toast = useToast();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [fatal, setFatal] = useState<null | { kind: "invalid" | "revoked"; msg?: string }>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("teacher_get_workspace", { p_token: token });
    if (error) {
      const c = errCode(error);
      if (c === "ACCESO_REVOCADO") setFatal({ kind: "revoked", msg: errMsg(error) });
      else if (c === "ENLACE_INVALIDO") setFatal({ kind: "invalid", msg: errMsg(error) });
      else setErr(errMsg(error));
      return;
    }
    setErr(""); setWs(data as Workspace);
  }, [token]);

  useEffect(() => {
    load();
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(load, 30000); // detecta el cierre o la revocación sin recargar
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, [load]);

  if (fatal) return <StatusScreen kind={fatal.kind} message={fatal.msg} />;
  if (!ws) return <MaestraShell>{err ? <div className="pt-10"><ErrorBox message={err} onRetry={load} /></div> : <PageLoader />}</MaestraShell>;

  const openAdd = () => { setName(""); setKey(crypto.randomUUID()); setAdding(true); };
  async function create(e: React.FormEvent) {
    e.preventDefault();
    const n = name.replace(/\s+/g, " ").trim();
    if (!n || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    const { data, error } = await supabase.rpc("teacher_create_group", { p_token: token, p_key: key, p_name: n });
    busyRef.current = false; setBusy(false);
    if (error) {
      const c = errCode(error);
      if (c === "ACCESO_REVOCADO") { setFatal({ kind: "revoked", msg: errMsg(error) }); return; }
      toast(errMsg(error), "error");
      if (c === "CERRADO") { setAdding(false); load(); }
      return;
    }
    router.push(`/maestra/${token}/grupo/${data as string}`);
  }

  const total = ws.groups.reduce((a, g) => a + g.students, 0);
  return (
    <MaestraShell academy={ws.academy}>
      <section className="mt-5 rounded-[26px] p-6 text-white relative overflow-hidden" style={{ background: "linear-gradient(155deg,#16306b 0%,#0a1c47 100%)", boxShadow: "0 24px 50px -22px rgb(10 28 71 / .8)" }}>
        <div className="text-[12px] font-bold tracking-[0.14em] uppercase text-[#e8c35a]">Sesión fotográfica</div>
        <h1 className="text-[30px] leading-[1.05] font-extrabold tracking-tight mt-1.5 break-words">{ws.event_name}</h1>
        <div className="mt-4 space-y-1.5 text-white/85 text-[15.5px]">
          <div className="flex items-center gap-2.5"><CalendarDays size={17} className="text-[#e8c35a] shrink-0" /><span className="first-letter:uppercase">{fmtDate(ws.event_date)}</span></div>
          {ws.event_time && <div className="flex items-center gap-2.5"><Clock size={17} className="text-[#e8c35a] shrink-0" />{fmtTime(ws.event_time)}</div>}
        </div>
      </section>

      <div className="mt-4">
        {ws.is_open ? (
          <div className="rounded-2xl bg-blue-soft text-blue px-4 py-3.5 text-[15px] font-medium leading-snug">
            Puedes agregar y modificar tus grupos hasta el <b>{fmtDateTime(ws.deadline)}</b>
          </div>
        ) : <ClosedBanner deadline={ws.deadline} />}
      </div>

      <div className="flex items-end justify-between gap-3 mt-7 mb-3">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-tight">Mis grupos</h2>
          <div className="text-[14px] text-ink-2">{ws.groups.length} {ws.groups.length === 1 ? "grupo" : "grupos"} · {total} {total === 1 ? "alumna" : "alumnas"}</div>
        </div>
        {ws.is_open && ws.groups.length > 0 && <button className="btn btn-sm" onClick={openAdd}><Plus size={18} /> Agregar grupo</button>}
      </div>

      {ws.groups.length === 0 ? (
        <div className="card text-center px-6 py-10">
          <div className="w-14 h-14 rounded-2xl bg-blue-soft text-blue grid place-items-center mx-auto mb-4"><UsersRound size={26} /></div>
          <div className="font-bold text-[18px]">{ws.is_open ? "Aún no tienes grupos" : "No registraste grupos"}</div>
          {ws.is_open && (
            <>
              <p className="text-ink-2 text-[15px] mt-1 mb-5">Agrega tu primer grupo y después escribe sus alumnas.</p>
              <button className="btn btn-lg w-full" onClick={openAdd}><Plus size={21} /> Agregar grupo</button>
            </>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {ws.groups.map((g, i) => (
            <li key={g.id} className="anim-rise" style={{ ["--i" as string]: Math.min(i, 8) }}>
              <Link href={`/maestra/${token}/grupo/${g.id}`} className="card p-4 flex items-center gap-4 active:scale-[0.985] transition-transform">
                <div className="w-12 h-12 rounded-2xl bg-blue-soft text-blue grid place-items-center font-extrabold text-[18px] shrink-0">{g.name.trim()[0]?.toUpperCase()}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[18px] tracking-tight break-words leading-tight">{g.name}</div>
                  <div className={cn("text-[14px] mt-0.5", g.students === 0 ? "text-amber font-semibold" : "text-ink-2")}>
                    {g.students === 0 ? "Falta agregar alumnas" : `${g.students} ${g.students === 1 ? "alumna" : "alumnas"}`} · <span className="font-mono">{g.folio}</span>
                  </div>
                </div>
                <ChevronRight size={20} className="text-ink-3 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {err && <div className="mt-4"><ErrorBox message={err} onRetry={load} /></div>}

      <Sheet open={adding} onClose={() => !busy && setAdding(false)} title="Agregar grupo" size="sm">
        <form onSubmit={create}>
          <label className="label" htmlFor="gname">Nombre del grupo</label>
          <input id="gname" className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Estrellitas" maxLength={80} />
          <button className="btn btn-lg w-full mt-5" disabled={busy || !name.trim()}>{busy ? <Spinner /> : "Crear grupo"}</button>
        </form>
      </Sheet>
    </MaestraShell>
  );
}
