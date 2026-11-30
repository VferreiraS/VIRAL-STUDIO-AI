"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Check, CopyPlus, Download, Pencil, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import type { ProjectDTO } from "@/lib/types";
import { api, cn, fmtBytes, fmtDateTime, fmtDur } from "@/lib/format";
import { PLATFORMS, platformMeta } from "@/lib/platforms-meta";
import { fullReport } from "@/lib/package-text";
import { Dialog, Spinner, StatusBadge } from "./ui/primitives";
import { CopyButton } from "./copy-button";
import { useToast } from "./toast";
import { haptic } from "@/lib/haptics";
import { Processing } from "./results/processing";
import { PlayerHandle, VideoCompare } from "./results/video-compare";
import { CriteriaGrid, ScoreHeader, TopImprovements } from "./results/score-section";
import { Timeline } from "./results/timeline";
import { Report, StrengthsWeaknesses } from "./results/report";
import { ContentSection } from "./results/content-section";
import { PlatformSection, type RulesLite } from "./results/platform-section";
import { MetadataSection } from "./results/metadata-section";

export function ProjectView({ initial, rules }: { initial: ProjectDTO; rules: RulesLite }) {
  const router = useRouter();
  const { toast } = useToast();
  const [p, setP] = useState(initial);
  const [platformId, setPlatformId] = useState(initial.platforms[0]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial.name);
  const [dialog, setDialog] = useState<null | "delete" | "version">(null);
  const player = useRef<PlayerHandle>(null);
  const prevStatus = useRef(initial.status);
  const active = p.status === "queued" || p.status === "processing";

  const refresh = useCallback(async () => {
    try { const r = await api<{ project: ProjectDTO }>(`/api/projects/${p.id}`); setP(r.project); } catch { /* mantém o último estado */ }
  }, [p.id]);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, 1500);
    return () => clearInterval(t);
  }, [active, refresh]);
  useEffect(() => { // volta do segundo plano / reconexão: busca o estado real no servidor na hora
    const go = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", go);
    window.addEventListener("pageshow", go);
    window.addEventListener("online", go);
    return () => { document.removeEventListener("visibilitychange", go); window.removeEventListener("pageshow", go); window.removeEventListener("online", go); };
  }, [refresh]);
  useEffect(() => {
    if (prevStatus.current !== p.status && p.status === "done") { haptic("success"); toast("Análise concluída!"); router.refresh(); }
    prevStatus.current = p.status;
  }, [p.status, toast, router]);
  useEffect(() => { if (!p.platforms.includes(platformId)) setPlatformId(p.platforms[0]); }, [p.platforms, platformId]);

  const act = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast((e as Error).message, "err"); } setBusy(false); };
  const cancel = () => act(async () => { await api(`/api/projects/${p.id}/cancel`, { method: "POST" }); toast("Cancelando…", "info"); await refresh(); });
  const reanalyze = () => act(async () => { await api(`/api/projects/${p.id}/reanalyze`, { method: "POST" }); toast("Reanálise iniciada"); await refresh(); });
  const remove = () => act(async () => { await api(`/api/projects/${p.id}`, { method: "DELETE" }); toast("Projeto excluído definitivamente"); router.replace("/projects"); router.refresh(); });
  const rename = () => act(async () => {
    const name = draft.trim();
    setEditing(false);
    if (!name || name === p.name) return;
    await api(`/api/projects/${p.id}`, { method: "PATCH", json: { name } });
    setP((c) => ({ ...c, name }));
    toast("Nome atualizado");
  });
  const seek = (t: number) => { player.current?.seek(t); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const header = (
    <header className="space-y-3">
      <Link href="/projects" className="inline-flex min-h-[36px] items-center gap-1.5 text-sm text-fg-mute hover:text-fg"><ArrowLeft className="h-4 w-4" />Projetos</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {editing ? (
            <form onSubmit={(e) => { e.preventDefault(); void rename(); }} className="flex max-w-xl items-center gap-1">
              <input autoFocus className="input !text-xl font-semibold" maxLength={120} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} aria-label="Nome do projeto" />
              <button className="btn btn-quiet btn-icon text-ok" aria-label="Salvar nome"><Check className="h-5 w-5" /></button>
              <button type="button" className="btn btn-quiet btn-icon" aria-label="Cancelar" onClick={() => setEditing(false)}><X className="h-5 w-5" /></button>
            </form>
          ) : (
            <h1 className="flex items-center gap-2 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
              <span className="min-w-0 break-words">{p.name}</span>
              <button className="btn btn-quiet btn-icon shrink-0" aria-label="Renomear" onClick={() => { setDraft(p.name); setEditing(true); }}><Pencil className="h-4 w-4" /></button>
            </h1>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-mute">
            <StatusBadge status={p.status} />
            {p.version > 1 && <span className="chip">versão {p.version}</span>}
            {p.platforms.map((id) => <span key={id} className="chip"><span className="h-1.5 w-1.5 rounded-full" style={{ background: platformMeta(id)?.color }} />{platformMeta(id)?.short}</span>)}
            <span className="num">{p.media ? `${fmtDur(p.media.duration)} · ${p.media.width}×${p.media.height} · ${p.media.formatLabel} · ` : ""}{fmtBytes(p.size)} · {fmtDateTime(p.createdAt)}</span>
          </div>
        </div>
      </div>
      {p.status === "done" && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          <CopyButton size="sm" className="btn-primary !text-[#1a0d08]" label="Copiar tudo" toastLabel="Relatório completo" text={() => fullReport(p, p.content)} />
          <a className={cn("btn btn-ghost btn-sm shrink-0", !p.files.clean && "pointer-events-none opacity-45")} href={`/api/projects/${p.id}/media/clean?download=1`} download><Download className="h-4 w-4" />Baixar otimizado</a>
          <button className="btn btn-ghost btn-sm shrink-0" onClick={reanalyze} disabled={busy || p.filesExpired}><RefreshCw className="h-4 w-4" />Reanalisar</button>
          <button className="btn btn-ghost btn-sm shrink-0" onClick={() => setDialog("version")} disabled={p.filesExpired}><CopyPlus className="h-4 w-4" />Criar nova versão</button>
          <button className="btn btn-danger btn-sm shrink-0" onClick={() => setDialog("delete")}><Trash2 className="h-4 w-4" />Excluir</button>
        </div>
      )}
    </header>
  );

  if (active || (p.status !== "done" && !p.scoring)) {
    return <div className="space-y-6 animate-rise">{header}<Processing p={p} onCancel={cancel} onRetry={reanalyze} onDelete={() => setDialog("delete")} busy={busy} /><DeleteDialog open={dialog === "delete"} onClose={() => setDialog(null)} onConfirm={remove} busy={busy} name={p.name} /></div>;
  }

  const ready = p.scoring && p.analysis && p.media && p.signals && p.content;
  return (
    <div className="space-y-6">
      {header}
      {p.warnings.length > 0 && (
        <div className="space-y-2">
          {p.warnings.map((w) => <div key={w} className="flex items-start gap-3 rounded-xl border border-warn/25 bg-warn/[0.07] px-4 py-3 text-sm text-fg-dim"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />{w}</div>)}
          {p.analysis?.engine === "local" && <Link href="/profile#integracoes" className="inline-flex items-center gap-1.5 text-xs text-iris underline-offset-2 hover:underline"><Sparkles className="h-3 w-3" />Como ativar a análise por IA</Link>}
        </div>
      )}
      {!ready ? <div className="card card-pad text-sm text-fg-dim">Os resultados deste projeto estão incompletos. Use “Reanalisar”.</div> : (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
            <VideoCompare ref={player} p={p} />
            <ScoreHeader s={p.scoring!} primaryLabel={platformMeta(p.platforms[0])?.label ?? ""} />
          </div>
          <Timeline duration={p.media!.duration} signals={p.signals!} analysis={p.analysis} onSeek={seek} />
          <section className="space-y-3"><Heading n="01" t="Critérios de avaliação" /><CriteriaGrid s={p.scoring!} /><TopImprovements s={p.scoring!} /></section>
          <section className="space-y-3"><Heading n="02" t="Pontos fortes e fracos" /><StrengthsWeaknesses p={p} /></section>
          <section className="space-y-3"><Heading n="03" t="Análise do conteúdo" /><Report p={p} onSeek={seek} /></section>
          <section className="space-y-3"><Heading n="04" t="Títulos, legendas, hashtags e CTA" /><ContentSection project={p} setProject={(fn) => setP(fn)} platformId={platformId} setPlatformId={setPlatformId} /></section>
          <section className="space-y-3"><Heading n="05" t="Otimização por plataforma" /><PlatformSection p={p} platformId={platformId} rules={rules} /></section>
          <section className="space-y-3"><Heading n="06" t="Metadados e privacidade" /><MetadataSection p={p} /></section>
        </>
      )}
      <VersionDialog open={dialog === "version"} onClose={() => setDialog(null)} p={p} />
      <DeleteDialog open={dialog === "delete"} onClose={() => setDialog(null)} onConfirm={remove} busy={busy} name={p.name} />
    </div>
  );
}

const Heading = ({ n, t }: { n: string; t: string }) => (<h2 className="flex items-baseline gap-3 pt-3"><span className="num text-xs text-ember">{n}</span><span className="text-xl font-semibold tracking-tight">{t}</span></h2>);

function DeleteDialog({ open, onClose, onConfirm, busy, name }: { open: boolean; onClose: () => void; onConfirm: () => void; busy: boolean; name: string }) {
  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title="Excluir projeto?" footer={<><button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancelar</button><button className="btn btn-danger" onClick={onConfirm} disabled={busy}>{busy && <Spinner />}Excluir definitivamente</button></>}>
      <p><b className="text-fg">{name}</b> será apagado com o vídeo original, a versão limpa e todas as análises. Os arquivos são sobrescritos antes da remoção. Não dá para desfazer.</p>
    </Dialog>
  );
}

function VersionDialog({ open, onClose, p }: { open: boolean; onClose: () => void; p: ProjectDTO }) {
  const router = useRouter();
  const { toast } = useToast();
  const [platforms, setPlatforms] = useState(p.platforms);
  const [instructions, setInstructions] = useState(p.options.instructions ?? "");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await api<{ projectId: string }>(`/api/projects/${p.id}/version`, { method: "POST", json: { platforms, instructions: instructions || undefined } });
      toast("Nova versão em processamento");
      router.push(`/projects/${r.projectId}`);
    } catch (e) { toast((e as Error).message, "err"); setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title="Criar nova versão" footer={<><button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancelar</button><button className="btn btn-primary" onClick={go} disabled={busy || !platforms.length}>{busy ? <Spinner /> : <Sparkles className="h-4 w-4" />}Analisar nova versão</button></>}>
      <p>Reanalisa o mesmo vídeo com outras plataformas e direção criativa, mantendo esta versão intacta.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {PLATFORMS.map((m) => { const on = platforms.includes(m.id); return <button key={m.id} aria-pressed={on} onClick={() => setPlatforms((c) => (on ? c.filter((x) => x !== m.id) : [...c, m.id]))} className={cn("flex min-h-[48px] items-center gap-2 rounded-xl border px-3 text-left text-sm transition", on ? "border-white/30 bg-white/[0.07] text-fg" : "border-white/10 text-fg-dim")}><span className="h-2 w-2 rounded-full" style={{ background: m.color }} />{m.label}</button>; })}
      </div>
      <label className="label mt-4" htmlFor="vi">Direção criativa</label>
      <textarea id="vi" className="input min-h-[80px] py-3" maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Ex.: tom mais formal, focar em iniciantes…" />
    </Dialog>
  );
}
