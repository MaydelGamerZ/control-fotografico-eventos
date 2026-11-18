"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/EventForm";

export default function NuevoEvento() {
  return (
    <div className="max-w-[640px]">
      <Link href="/admin/eventos" className="inline-flex items-center gap-1.5 text-blue font-semibold mb-4"><ArrowLeft size={18} /> Eventos</Link>
      <h1 className="text-[32px] font-extrabold tracking-tight leading-tight mb-1">Crear evento</h1>
      <p className="text-ink-2 mb-6">Después podrás generar los accesos privados para las maestras.</p>
      <EventForm />
    </div>
  );
}
