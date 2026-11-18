"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { BrandMark, ErrorBox, PageLoader, Spinner, ThemeToggle } from "@/components/ui";

export default function Login() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) {
        const { data: ok } = await supabase.rpc("is_admin");
        if (ok) { router.replace("/admin"); return; }
        await supabase.auth.signOut();
      }
      setChecking(false);
    });
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    let loginEmail = email.trim();
    if (!loginEmail.includes("@")) {
      // Inicio de sesión por nombre de usuario: se resuelve el correo en el servidor
      const { data } = await supabase.rpc("admin_login_email", { p_username: loginEmail });
      loginEmail = (data as string | null) ?? "";
    }
    const { error } = loginEmail ? await supabase.auth.signInWithPassword({ email: loginEmail, password: pass }) : { error: new Error("x") };
    if (error) { setBusy(false); setErr("Usuario o contraseña incorrectos."); return; }
    const { data: ok } = await supabase.rpc("is_admin");
    if (!ok) { await supabase.auth.signOut(); setBusy(false); setErr("Esta cuenta no tiene acceso de administrador."); return; }
    router.replace("/admin");
  }

  if (checking) return <PageLoader />;
  return (
    <div className="min-h-dvh grid place-items-center p-5 relative">
      <ThemeToggle className="!absolute top-3 right-3" />
      <form onSubmit={submit} className="card w-full max-w-[400px] p-7 anim-rise">
        <div className="flex justify-center -mt-2 mb-2"><BrandMark size={170} /></div>
        <h1 className="text-[24px] font-extrabold tracking-tight text-center">Panel del fotógrafo</h1>
        <p className="text-ink-2 text-center mt-1 mb-6">Inicia sesión para continuar.</p>
        {err && <div className="mb-4"><ErrorBox message={err} /></div>}
        <div className="mb-4">
          <label className="label" htmlFor="em">Usuario</label>
          <input id="em" className="input" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="mb-6">
          <label className="label" htmlFor="pw">Contraseña</label>
          <div className="relative">
            <input id="pw" className="input !pr-12" type={show ? "text" : "password"} autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={show}
              className="icon-btn absolute right-1 top-1/2 -translate-y-1/2">{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
          </div>
        </div>
        <button className="btn w-full" disabled={busy || !email || !pass}>{busy ? <Spinner /> : <><Lock size={18} /> Entrar</>}</button>
      </form>
    </div>
  );
}
