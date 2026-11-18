"use client";
import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "./ui";

export type Row = { k: string; id?: string; name: string };
export const newRow = (name = "", id?: string): Row => ({ k: crypto.randomUUID(), id, name });
export const normName = (s: string) => s.replace(/\s+/g, " ").trim();

/** Claves (en minúsculas) de nombres repetidos dentro de la lista. */
export function duplicateKeys(rows: Row[]) {
  const seen = new Set<string>(), dup = new Set<string>();
  rows.forEach((r) => {
    const k = normName(r.name).toLowerCase();
    if (!k) return;
    if (seen.has(k)) dup.add(k);
    seen.add(k);
  });
  return dup;
}

export function StudentListEditor({ rows, onChange, showErrors }: { rows: Row[]; onChange: (r: Row[]) => void; showErrors?: boolean }) {
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const dups = duplicateKeys(rows);

  useEffect(() => {
    if (focusKey && refs.current[focusKey]) {
      refs.current[focusKey]!.focus();
      refs.current[focusKey]!.scrollIntoView({ block: "center", behavior: "smooth" });
      setFocusKey(null);
    }
  }, [focusKey, rows]);

  const set = (k: string, name: string) => onChange(rows.map((r) => (r.k === k ? { ...r, name } : r)));
  const addAfter = (index: number) => {
    const r = newRow();
    const next = [...rows]; next.splice(index + 1, 0, r);
    onChange(next); setFocusKey(r.k);
  };
  const remove = (k: string) => {
    const next = rows.filter((r) => r.k !== k);
    onChange(next.length ? next : [newRow()]);
  };
  const paste = (index: number, text: string) => {
    const parts = text.split(/[\r\n;]+/).map(normName).filter(Boolean);
    if (parts.length < 2) return false;
    const next = [...rows];
    next[index] = { ...next[index], name: parts[0] };
    next.splice(index + 1, 0, ...parts.slice(1).map((p) => newRow(p)));
    onChange(next);
    return true;
  };

  return (
    <div>
      <ul className="space-y-2.5">
        {rows.map((r, i) => {
          const key = normName(r.name).toLowerCase();
          const isDup = key && dups.has(key);
          const empty = showErrors && !normName(r.name) && rows.length === 1;
          return (
            <li key={r.k} className="anim-rise">
              <div className="flex items-center gap-2">
                <span className="w-7 shrink-0 text-center text-[13px] font-bold text-ink-3 tabular-nums" aria-hidden>{i + 1}</span>
                <label className="sr-only" htmlFor={`al-${r.k}`}>Alumna {i + 1}</label>
                <input
                  id={`al-${r.k}`}
                  ref={(el) => { refs.current[r.k] = el; }}
                  className={cn("input", (isDup || empty) && "invalid")}
                  value={r.name}
                  placeholder={`Alumna ${i + 1}: nombre completo`}
                  maxLength={120}
                  autoComplete="off"
                  enterKeyHint="next"
                  onChange={(e) => set(r.k, e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (normName(r.name)) addAfter(i); } }}
                  onPaste={(e) => { if (paste(i, e.clipboardData.getData("text"))) e.preventDefault(); }}
                />
                <button type="button" className="icon-btn red shrink-0" onClick={() => remove(r.k)} aria-label={`Eliminar alumna ${i + 1}`}><Trash2 size={19} /></button>
              </div>
              {isDup && <p className="text-[13px] text-red mt-1.5 ml-9">Este nombre está repetido en la lista.</p>}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-soft w-full mt-4" onClick={() => addAfter(rows.length - 1)}>
        <Plus size={20} /> Agregar otra alumna
      </button>
      <p className="text-[13px] text-ink-3 text-center mt-3">Consejo: pega una lista con un nombre por línea y se separará sola.</p>
    </div>
  );
}
