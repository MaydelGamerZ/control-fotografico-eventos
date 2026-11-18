"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, LayoutDashboard, LogOut, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { BrandMark, PageLoader, ThemeToggle, cn } from "@/components/ui";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ok, setOk] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { router.replace("/admin/login"); return; }
      const { data: admin } = await supabase.rpc("is_admin");
      if (!admin) { await supabase.auth.signOut(); router.replace("/admin/login"); return; }
      if (alive) setOk(true);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((e) => { if (e === "SIGNED_OUT") router.replace("/admin/login"); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [router]);

  if (!ok) return <PageLoader />;
  // El modo sesión usa toda la pantalla, sin navegación.
  if (pathname.endsWith("/sesion")) return <>{children}</>;

  const nav = [
    { href: "/admin", label: "Panel", icon: LayoutDashboard, active: pathname === "/admin" },
    { href: "/admin/eventos", label: "Eventos", icon: CalendarDays, active: pathname.startsWith("/admin/eventos") && !pathname.endsWith("/nuevo") },
  ];
  const signOut = () => supabase.auth.signOut();

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-card border-r border-line p-5">
        <div className="flex flex-col items-center mb-6"><BrandMark size={132} /></div>
        <Link href="/admin/eventos/nuevo" className="btn mb-6"><Plus size={20} /> Crear evento</Link>
        <nav className="space-y-1">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className={cn("flex items-center gap-3 h-12 px-4 rounded-2xl font-semibold text-[16px] transition-colors", n.active ? "bg-blue-soft text-blue" : "text-ink-2 hover:bg-fill")}>
              <n.icon size={20} /> {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-1">
          <ThemeToggle label />
          <button onClick={signOut} className="flex items-center gap-3 h-12 px-4 rounded-2xl font-semibold text-ink-2 hover:bg-fill w-full"><LogOut size={20} /> Cerrar sesión</button>
        </div>
      </aside>

      <header className="lg:hidden safe-t sticky top-0 z-30 bg-canvas/85 backdrop-blur-xl px-5 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2 font-extrabold tracking-tight"><BrandMark size={42} /> FotoControl</div>
        <div className="flex items-center"><ThemeToggle /><button onClick={signOut} className="icon-btn" aria-label="Cerrar sesión"><LogOut size={20} /></button></div>
      </header>

      <main className="px-5 lg:px-10 pt-4 lg:pt-10 pb-32 lg:pb-16 max-w-[1100px] mx-auto">{children}</main>

      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-card/90 backdrop-blur-xl border-t border-line safe-b pt-2 px-6" aria-label="Navegación">
        <div className="max-w-[420px] mx-auto grid grid-cols-3 items-center">
          <Link href="/admin" className={cn("flex flex-col items-center gap-0.5 text-[12px] font-semibold py-1", nav[0].active ? "text-blue" : "text-ink-3")}><LayoutDashboard size={23} />Panel</Link>
          <Link href="/admin/eventos/nuevo" aria-label="Crear evento" className="justify-self-center -mt-6 w-14 h-14 rounded-full bg-blue text-white grid place-items-center shadow-pop active:scale-95 transition-transform"><Plus size={28} /></Link>
          <Link href="/admin/eventos" className={cn("flex flex-col items-center gap-0.5 text-[12px] font-semibold py-1", nav[1].active ? "text-blue" : "text-ink-3")}><CalendarDays size={23} />Eventos</Link>
        </div>
      </nav>
    </div>
  );
}
