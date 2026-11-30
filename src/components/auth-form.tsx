"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { api, cn } from "@/lib/format";
import { Spinner } from "./ui/primitives";
import { Logo } from "./nav";

export function AuthForm({ allowRegistration }: { allowRegistration: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [consent, setConsent] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr("");
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: { name: f.get("name"), email: f.get("email"), password: f.get("password"), consent } });
      router.replace("/");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden border-r border-white/[0.06] p-12 lg:flex lg:flex-col lg:justify-between">
        <Logo />
        <div className="relative z-10 max-w-lg">
          <p className="eyebrow mb-4">Estúdio de preparação de vídeo</p>
          <h1 className="text-[44px] font-semibold leading-[1.05] tracking-tight"><span className="sheen-text">Da gravação ao post</span> pronto para publicar.</h1>
          <p className="mt-5 text-[17px] leading-relaxed text-fg-dim">Envie um vídeo. Receba análise do conteúdo inteiro, pontuação transparente, títulos, legendas, hashtags por plataforma e uma versão sem metadados privados.</p>
          <ul className="mt-8 space-y-3 text-sm text-fg-dim">
            {["Análise visual, de áudio e de retenção — baseada em medições reais (FFmpeg)", "Remoção verificada de GPS, dispositivo e datas, preservando créditos e direitos", "Privado por padrão. Seus vídeos nunca são públicos."].map((t) => (
              <li key={t} className="flex gap-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ember" />{t}</li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-fg-mute">Estimativas de potencial não são previsão de viralização.</p>
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full opacity-60 blur-3xl" style={{ background: "radial-gradient(circle,rgba(255,90,60,.28),transparent 65%)" }} />
      </section>
      <section className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-[400px] animate-rise">
          <Logo className="mb-8 lg:hidden" />
          <div className="mb-6 grid grid-cols-2 rounded-xl border border-white/10 bg-ink-900 p-1" role="tablist">
            {(["login", "register"] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} disabled={m === "register" && !allowRegistration} onClick={() => { setMode(m); setErr(""); }} className={cn("min-h-[42px] rounded-lg text-sm font-medium transition disabled:opacity-40", mode === m ? "bg-white/[0.09] text-fg" : "text-fg-mute hover:text-fg")}>
                {m === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === "register" && (
              <div><label className="label" htmlFor="name">Nome</label><input id="name" name="name" className="input" autoComplete="name" required minLength={2} placeholder="Como devemos te chamar?" /></div>
            )}
            <div><label className="label" htmlFor="email">E-mail</label><input id="email" name="email" type="email" className="input" autoComplete="email" inputMode="email" required placeholder="voce@exemplo.com" /></div>
            <div>
              <label className="label" htmlFor="password">Senha</label>
              <input id="password" name="password" type="password" className="input" autoComplete={mode === "login" ? "current-password" : "new-password"} required placeholder={mode === "register" ? "Mín. 10 caracteres, letras e números" : "Sua senha"} />
            </div>
            {mode === "register" && (
              <label className="flex cursor-pointer items-start gap-3 text-[13px] leading-snug text-fg-dim">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#ff5a3c]" />
                <span>Li e aceito a <Link href="/privacidade" target="_blank" className="text-fg underline decoration-white/30 underline-offset-2">Política de Privacidade</Link> (LGPD) e o tratamento dos meus vídeos para análise.</span>
              </label>
            )}
            {err && <p role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{err}</p>}
            <button className="btn btn-primary w-full" disabled={busy || (mode === "register" && !consent)}>
              {busy ? <Spinner /> : null}{mode === "login" ? "Entrar" : "Criar conta"}{!busy && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
