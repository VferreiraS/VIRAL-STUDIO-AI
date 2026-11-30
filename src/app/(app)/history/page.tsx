import Link from "next/link";
import { CheckCircle2, CircleAlert, CircleX, Clock, History as HistoryIcon } from "lucide-react";
import { getUser } from "@/server/auth";
import { listProjects } from "@/server/projects";
import { LiveRefresh } from "@/components/live-refresh";
import { Empty, PlatformDot } from "@/components/ui/primitives";
import { MiniScore } from "@/components/score";
import { Thumb } from "@/components/project-card";
import { fmtDur } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Histórico" };

const dayKey = (t: number) => new Date(t).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
function dayLabel(t: number) {
  const d = dayKey(t);
  if (d === dayKey(Date.now())) return "Hoje";
  if (d === dayKey(Date.now() - 86400_000)) return "Ontem";
  return new Date(t).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "America/Sao_Paulo" });
}

/** Linha do tempo cronológica de tudo que foi processado (diferente de Projetos, que é a biblioteca de gestão). */
export default async function HistoryPage() {
  const user = (await getUser())!;
  const projects = listProjects(user.id, { limit: 200 });
  const groups: { label: string; items: typeof projects }[] = [];
  for (const p of projects) {
    const label = dayLabel(p.createdAt);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(p); else groups.push({ label, items: [p] });
  }
  const icon = (s: string) => s === "done" ? <CheckCircle2 className="h-4 w-4 text-ok" /> : s === "failed" ? <CircleX className="h-4 w-4 text-bad" /> : s === "cancelled" ? <CircleAlert className="h-4 w-4 text-fg-mute" /> : <Clock className="h-4 w-4 animate-pulse text-amber2" />;
  const text = (s: string) => ({ done: "Análise concluída", failed: "Falhou", cancelled: "Cancelado", queued: "Na fila", processing: "Processando" }[s] ?? s);
  return (
    <div className="space-y-5 animate-rise">
      <LiveRefresh active={projects.some((p) => p.status === "processing" || p.status === "queued")} />
      <header><p className="eyebrow">Linha do tempo</p><h1 className="mt-1 text-[28px] font-semibold tracking-tight">Histórico</h1></header>
      {groups.length === 0 ? <div className="card"><Empty icon={<HistoryIcon className="h-6 w-6" />} title="Nada por aqui ainda">Cada vídeo analisado aparece aqui em ordem cronológica.</Empty></div> : groups.map((g) => (
        <section key={g.label}>
          <h2 className="eyebrow mb-2 capitalize">{g.label}</h2>
          <ul className="card divide-y divide-white/[0.06] overflow-hidden">
            {g.items.map((p) => (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="flex min-h-[72px] items-center gap-3 px-3.5 py-3 transition active:bg-white/[0.06]">
                  <Thumb p={p} className="h-12 w-12 shrink-0 rounded-xl border border-white/10" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[15px] font-medium"><span className="truncate">{p.name}</span>{p.version > 1 && <span className="chip !px-1.5 !py-0 text-[10px]">v{p.version}</span>}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-fg-mute">
                      <span className="flex items-center gap-1">{icon(p.status)}{text(p.status)}</span>
                      <span className="num">{new Date(p.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</span>
                      {p.duration ? <span className="num">{fmtDur(p.duration)}</span> : null}
                      {p.platforms.slice(0, 2).map((id) => <PlatformDot key={id} id={id} />)}
                    </div>
                  </div>
                  {p.score !== null && <MiniScore value={p.score} />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
