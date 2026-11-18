"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, Trash2 } from "lucide-react";
import { supabase, errCode, errMsg } from "@/lib/supabase";
import { ClosedBanner, FooterBar, MaestraShell, StatusScreen } from "@/components/MaestraShell";
import { StudentListEditor, duplicateKeys, newRow, normName, type Row } from "@/components/StudentListEditor";
import { Confirm, ErrorBox, PageLoader, Spinner, cn, useToast } from "@/components/ui";

type Loaded = {
  event_name: string; academy: string; deadline: string; is_open: boolean; id: string; name: string; folio: string;
  students: { id: string; name: string }[];
};

export default function GrupoMaestra() {
  const { token, id } = useParams<{ token: string; id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<Loaded | null>(null);
  const [fatal, setFatal] = useState<null | { kind: "invalid" | "revoked"; msg?: string }>(null);
  const [loadErr, setLoadErr] = useState("");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [saved, setSaved] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [askDelete, setAskDelete] = useState(false);
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);

  const apply = (d: Loaded) => {
    setData(d); setName(d.name);
    const r = d.students.map((s) => newRow(s.name, s.id));
    setRows(r.length ? r : [newRow()]);
    setSaved(JSON.stringify([d.name, d.students.map((s) => s.name)]));
  };

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("teacher_get_group", { p_token: token, p_group: id });
    if (error) {
      const c = errCode(error);
      if (c === "ACCESO_REVOCADO") setFatal({ kind: "revoked", msg: errMsg(error) });
      else if (c === "ENLACE_INVALIDO" || c === "GRUPO_NO_ENCONTRADO") setFatal({ kind: "invalid", msg: errMsg(error) });
      else setLoadErr(errMsg(error));
      return;
    }
    setLoadErr(""); apply(data as Loaded);
  }, [token, id]);

  useEffect(() => { load(); }, [load]);

  const names = rows.map((r) => normName(r.name)).filter(Boolean);
  const dups = duplicateKeys(rows).size > 0;
  const savedParsed: [string, string[]] = saved ? JSON.parse(saved) : ["", []];
  const dirty = !!data && JSON.stringify([normName(name), names]) !== JSON.stringify([normName(savedParsed[0]), savedParsed[1].map(normName)]);
  dirtyRef.current = dirty;

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  if (fatal) return <StatusScreen kind={fatal.kind} message={fatal.msg} />;
  if (!data) return <MaestraShell>{loadErr ? <div className="pt-10"><ErrorBox message={loadErr} onRetry={load} /></div> : <PageLoader />}</MaestraShell>;

  const open = data.is_open;
  const valid = !!normName(name) && names.length >= 1 && !dups;

  async function save() {
    setTouched(true); setErr("");
    if (!valid || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    const { error } = await supabase.rpc("teacher_save_group", {
      p_token: token, p_group: id, p_name: normName(name),
      p_students: rows.filter((r) => normName(r.name)).map((r) => ({ id: r.id ?? null, name: normName(r.name) })),
    });
    busyRef.current = false; setBusy(false);
    if (error) {
      const c = errCode(error);
      if (c === "ACCESO_REVOCADO") { setFatal({ kind: "revoked", msg: errMsg(error) }); return; }
      if (c === "CERRADO") { toast(errMsg(error), "error"); load(); return; }
      setErr(errMsg(error)); return;
    }
    dirtyRef.current = false;
    toast(`Grupo guardado · ${names.length} ${names.length === 1 ? "alumna" : "alumnas"}`);
    router.push(`/maestra/${token}`);
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.rpc("teacher_delete_group", { p_token: token, p_group: id });
    setBusy(false);
    if (error) { setAskDelete(false); toast(errMsg(error), "error"); if (errCode(error) === "CERRADO") load(); return; }
    dirtyRef.current = false;
    toast("Grupo eliminado");
    router.push(`/maestra/${token}`);
  }

  return (
    <MaestraShell
      academy={data.academy}
      footer={open && (
        <FooterBar>
          <button className={cn("btn btn-lg btn-green flex-1", !valid && "opacity-60")} onClick={save} disabled={busy}>
            {busy ? <><Spinner /> Guardando…</> : <><Save size={20} /> Guardar grupo</>}
          </button>
        </FooterBar>
      )}
    >
      <Link href={`/maestra/${token}`} className="inline-flex items-center gap-1.5 text-blue font-semibold mt-4 mb-1"><ArrowLeft size={18} /> Mis grupos</Link>
      <div className="text-[13px] font-bold tracking-[0.1em] uppercase text-blue mt-2">{data.event_name}</div>
      <h1 className="text-[30px] font-extrabold tracking-tight leading-tight break-words">{open ? "Grupo" : data.name}</h1>
      <div className="text-ink-2 text-[15px] mt-1">Folio <span className="font-mono font-bold text-ink tracking-wider">{data.folio}</span></div>

      {!open && <div className="mt-5"><ClosedBanner deadline={data.deadline} /></div>}

      {open ? (
        <>
          <div className="mt-6 mb-6">
            <label className="label" htmlFor="gn">Nombre del grupo</label>
            <input id="gn" className={cn("input", touched && !normName(name) && "invalid")} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div className="flex items-center justify-between mb-2">
            <div className="label !mb-0">Alumnas</div>
            <span className="pill pill-blue">{names.length} registrada{names.length === 1 ? "" : "s"}</span>
          </div>
          <StudentListEditor rows={rows} onChange={setRows} showErrors={touched} />
          {touched && !valid && (
            <p role="alert" className="text-red text-[15px] font-medium mt-4 text-center">
              {dups ? "Hay nombres repetidos: revísalos para guardar." : names.length < 1 ? "Agrega al menos una alumna." : "Escribe el nombre del grupo."}
            </p>
          )}
          {err && <div className="mt-4"><ErrorBox message={err} /></div>}
          <button className="btn btn-sm btn-danger mx-auto mt-10" onClick={() => setAskDelete(true)}><Trash2 size={17} /> Eliminar este grupo</button>
        </>
      ) : (
        <div className="mt-6">
          <div className="label">Alumnas ({data.students.length})</div>
          {data.students.length === 0 ? <div className="card p-6 text-center text-ink-2">Este grupo no tiene alumnas registradas.</div> : (
            <ol className="card divide-y divide-line">
              {data.students.map((s, i) => <li key={s.id} className="flex gap-3 px-4 py-3.5 text-[16px]"><span className="w-6 text-ink-3 tabular-nums text-right">{i + 1}</span>{s.name}</li>)}
            </ol>
          )}
        </div>
      )}

      <Confirm open={askDelete} danger busy={busy} title="¿Eliminar el grupo?" confirmLabel="Eliminar" onCancel={() => setAskDelete(false)} onConfirm={remove}
        text={<>Se eliminará <b>{data.name}</b> con sus {data.students.length} alumnas. Esta acción no se puede deshacer.</>} />
    </MaestraShell>
  );
}
