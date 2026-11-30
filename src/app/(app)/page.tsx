import Link from "next/link";
import { ArrowRight, Clock, Film, HardDrive, Layers, Sparkles, TrendingUp } from "lucide-react";
import { getUser } from "@/server/auth";
import { listProjects, userStats } from "@/server/projects";
import { integrationsStatus } from "@/server/integrations";
import { UploadPanel } from "@/components/upload-panel";
import { ProjectRow } from "@/components/project-card";
import { LiveRefresh } from "@/components/live-refresh";
import { fmtBytes, fmtDur } from "@/lib/format";
import { Empty } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const user = (await getUser())!;
  const stats = userStats(user.id);
  const projects = listProjects(user.id, { limit: 30 });
  const running = projects.filter((p) => p.status === "processing" || p.status === "queued");
  const recent = projects.filter((p) => p.status === "done").slice(0, 5);
  const hour = new Date().getHours();
  const greet = hour < 5 ? "Boa madrugada" : hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const first = user.name.split(" ")[0];
  const sys = await integrationsStatus();
  const missing = [!sys.llm.configured && "IA multimodal", sys.transcription.mode === "none" && "transcrição"].filter(Boolean) as string[];

  return (
    <div className="space-y-7">
      <LiveRefresh active={running.length > 0} />
      <header className="flex flex-wrap items-end justify-between gap-4 animate-rise">
        <div>
          <p className="eyebrow">{greet}</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-tight sm:text-4xl">Olá, {first}. <span className="text-fg-mute">O que vamos publicar hoje?</span></h1>
        </div>
        <Link href="/new" className="btn btn-primary hidden sm:inline-flex"><Sparkles className="h-4 w-4" /> Novo projeto</Link>
      </header>

      {missing.length > 0 && (
        <Link href="/profile#integracoes" className="flex items-start gap-3 rounded-xl border border-iris/30 bg-iris/10 px-4 py-3 text-sm text-fg-dim transition hover:bg-iris/15">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-iris" />
          <span><b className="text-fg">Modo parcial:</b> {missing.join(" e ")} não {missing.length > 1 ? "estão configuradas" : "está configurada"} neste servidor. Medições do FFmpeg, OCR local, ExifTool e limpeza de metadados funcionam normalmente; a análise criativa precisa de uma IA (Anthropic ou servidor compatível com OpenAI). <u className="underline-offset-2">Ver como ativar</u></span>
        </Link>
      )}

      <section className="grid gap-5 lg:grid-cols-[1.25fr_1fr] animate-rise" style={{ animationDelay: ".05s" }}>
        <div>
          <h2 className="eyebrow mb-2.5">Envio rápido</h2>
          <UploadPanel defaultPlatform={user.settings.defaultPlatform} quick />
        </div>
        <div>
          <h2 className="eyebrow mb-2.5">Uso</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Film, label: "Vídeos analisados", value: String(stats.done) },
              { icon: TrendingUp, label: "Pontuação média", value: stats.avgScore === null ? "–" : String(stats.avgScore) },
              { icon: Clock, label: "Conteúdo processado", value: stats.seconds ? fmtDur(stats.seconds) : "0:00" },
              { icon: HardDrive, label: "Armazenamento", value: fmtBytes(stats.bytes) },
            ].map((s) => (
              <div key={s.label} className="card card-pad !p-4">
                <s.icon className="h-4 w-4 text-fg-mute" />
                <div className="num mt-3 text-[26px] font-semibold leading-none tracking-tight">{s.value}</div>
                <div className="mt-1.5 text-xs text-fg-mute">{s.label}</div>
              </div>
            ))}
          </div>
          <div className="card card-pad !p-4 mt-3 flex items-center gap-3">
            <Layers className="h-4 w-4 text-fg-mute" />
            <div className="min-w-0 flex-1 text-sm"><span className="num font-semibold">{stats.inProgress}</span> <span className="text-fg-dim">em andamento</span> · <span className="num font-semibold">{stats.total}</span> <span className="text-fg-dim">projetos no total</span></div>
            <Link href="/profile" className="inline-flex min-h-[44px] items-center px-2 text-xs text-fg-mute underline underline-offset-2 hover:text-fg">Retenção</Link>
          </div>
        </div>
      </section>

      {running.length > 0 && (
        <section className="animate-rise">
          <h2 className="eyebrow mb-2.5">Em andamento</h2>
          <div className="card p-1.5">{running.map((p) => <ProjectRow key={p.id} p={p} />)}</div>
        </section>
      )}

      <section className="animate-rise">
        <div className="mb-2.5 flex items-center justify-between"><h2 className="eyebrow">Últimas análises</h2><Link href="/projects" className="flex min-h-[44px] items-center gap-1 px-1 text-xs text-fg-mute hover:text-fg">Ver todos <ArrowRight className="h-3 w-3" /></Link></div>
        <div className="card p-1.5">
          {recent.length ? recent.map((p) => <ProjectRow key={p.id} p={p} />) : (
            <Empty icon={<Film className="h-6 w-6" />} title="Nenhuma análise ainda">Envie seu primeiro vídeo acima. Em poucos minutos você recebe nota, títulos, legendas e a versão sem metadados privados.</Empty>
          )}
        </div>
      </section>
    </div>
  );
}
