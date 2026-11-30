"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FolderKanban, History, LayoutDashboard, LogOut, Plus, UserRound } from "lucide-react";
import { haptic } from "@/lib/haptics";
import { api, cn } from "@/lib/format";

const items = [
  { href: "/", label: "Início", icon: LayoutDashboard },
  { href: "/projects", label: "Projetos", icon: FolderKanban },
  { href: "/new", label: "Novo vídeo", icon: Plus, cta: true },
  { href: "/history", label: "Histórico", icon: History },
  { href: "/profile", label: "Perfil", icon: UserRound },
];
const active = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-semibold tracking-tight", className)}>
      <span className="grid h-8 w-8 place-items-center rounded-[10px] border border-white/10 bg-ink-850">
        <svg viewBox="0 0 512 512" className="h-5 w-5"><path d="M130 140l126 232 126-232" fill="none" stroke="#ff7a45" strokeWidth="66" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span>Viral Studio <span className="text-fg-mute font-normal">AI</span></span>
    </span>
  );
}

export function Sidebar({ name, email }: { name: string; email: string }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r border-white/[0.06] bg-ink-950/70 px-4 py-5 backdrop-blur-xl lg:flex">
      <Link href="/" className="px-1"><Logo /></Link>
      <Link href="/new" className="btn btn-primary mt-7 w-full"><Plus className="h-4 w-4" /> Novo projeto</Link>
      <nav className="mt-6 flex flex-col gap-1" aria-label="Principal">
        {items.filter((i) => !i.cta).map((i) => (
          <Link key={i.href} href={i.href} aria-current={active(path, i.href) ? "page" : undefined} className={cn("flex min-h-[42px] items-center gap-3 rounded-xl px-3 text-sm transition", active(path, i.href) ? "bg-white/[0.07] text-fg" : "text-fg-dim hover:bg-white/[0.04] hover:text-fg")}>
            <i.icon className={cn("h-[18px] w-[18px]", active(path, i.href) && "text-ember")} /> {i.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
        <div className="truncate text-sm font-medium">{name}</div>
        <div className="truncate text-xs text-fg-mute">{email}</div>
        <button onClick={logout} className="btn btn-quiet btn-sm mt-2 w-full justify-start px-2"><LogOut className="h-4 w-4" /> Sair</button>
      </div>
    </aside>
  );
}

export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Principal" className="bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.09] bg-ink-950/85 backdrop-blur-2xl backdrop-saturate-150 lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5 px-1 pt-1">
        {items.map((i) => {
          const on = active(path, i.href);
          return (
            <li key={i.href}>
              <Link href={i.href} onClick={() => haptic("light")} aria-label={i.label} aria-current={on ? "page" : undefined} className="nav-item flex min-h-[56px] flex-col items-center justify-center gap-[3px] text-[10.5px] font-medium">
                {i.cta ? (
                  <span className="nav-cta grid h-[46px] w-[46px] -translate-y-3 place-items-center rounded-[16px] text-[#1a0d08] transition active:scale-90" style={{ background: "linear-gradient(135deg,#ff6a45,#ffb547)", boxShadow: "0 10px 26px -8px rgba(255,90,60,.8), 0 0 0 4px rgb(9 8 13 / .9)" }}><i.icon className="h-6 w-6" strokeWidth={2.8} /></span>
                ) : (
                  <i.icon className={cn("h-[24px] w-[24px] transition", on ? "text-ember" : "text-fg-mute")} strokeWidth={on ? 2.4 : 1.9} />
                )}
                <span className={cn("nav-label", i.cta && "-mt-2.5", on || i.cta ? "text-fg" : "text-fg-mute")}>{i.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
