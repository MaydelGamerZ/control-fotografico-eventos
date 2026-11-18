"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { EventRow } from "@/lib/progress";
import { EventForm } from "@/components/EventForm";
import { ErrorBox, PageLoader } from "@/components/ui";

export default function EditarEvento() {
  const { id } = useParams<{ id: string }>();
  const [ev, setEv] = useState<EventRow | null | undefined>(undefined);
  useEffect(() => {
    supabase.from("events").select("*").eq("id", id).maybeSingle().then(({ data }) => setEv((data as EventRow) ?? null));
  }, [id]);
  if (ev === undefined) return <PageLoader />;
  if (ev === null) return <ErrorBox message="Evento no encontrado." />;
  return (
    <div className="max-w-[640px]">
      <Link href={`/admin/eventos/${id}`} className="inline-flex items-center gap-1.5 text-blue font-semibold mb-4"><ArrowLeft size={18} /> {ev.name}</Link>
      <h1 className="text-[32px] font-extrabold tracking-tight leading-tight mb-6">Modificar evento</h1>
      <EventForm event={ev} />
    </div>
  );
}
