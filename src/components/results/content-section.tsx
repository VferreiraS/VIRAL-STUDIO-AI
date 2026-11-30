"use client";
import { useState } from "react";
import { Hash, Megaphone, MessageSquareText, Plus, RefreshCw, Tags, Type } from "lucide-react";
import type { Content, ContentCategory, PlatformContent, ProjectDTO, Scoring } from "@/lib/types";
import { api, cn } from "@/lib/format";
import { PLATFORMS, platformMeta } from "@/lib/platforms-meta";
import { hashtagLine, platformPackage } from "@/lib/package-text";
import { CopyButton } from "../copy-button";
import { Spinner } from "../ui/primitives";
import { useToast } from "../toast";

const STYLE_LABEL: Record<string, string> = { curta: "Curta", envolvente: "Envolvente", cta: "Com chamada para ação", plataforma: "Adaptada à plataforma" };

function Section({ icon, title, hint, regen, busy, copy, children }: { icon: React.ReactNode; title: string; hint?: string; regen: () => void; busy: boolean; copy?: string | (() => string); children: React.ReactNode }) {
  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5 sm:px-5">
        <div className="min-w-0"><h3 className="flex items-center gap-2 text-[15px] font-semibold">{icon}{title}</h3>{hint && <p className="text-[11px] text-fg-mute">{hint}</p>}</div>
        <div className="flex shrink-0 items-center">
          {copy && <CopyButton text={copy} size="sm" label="Copiar tudo" toastLabel={title} />}
          <button onClick={regen} disabled={busy} className="btn btn-quiet btn-sm" aria-label={`Regenerar ${title}`}>{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}<span className="max-sm:hidden">Regenerar</span></button>
        </div>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

export function ContentSection({ project, setProject, platformId, setPlatformId }: { project: ProjectDTO; setProject: (fn: (p: ProjectDTO) => ProjectDTO) => void; platformId: string; setPlatformId: (id: string) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const content = project.content!;
  const c: PlatformContent | undefined = content.byPlatform[platformId];
  const missing = PLATFORMS.filter((p) => !project.platforms.includes(p.id));
  const meta = platformMeta(platformId);

  async function regen(cat: ContentCategory | "add", platform = platformId) {
    setBusy(cat === "add" ? platform : cat);
    try {
      const r = await api<{ content: Content; platforms: string[]; scoring: Scoring | null; warning: string | null }>(`/api/projects/${project.id}/regenerate`, { method: "POST", json: cat === "add" ? { platform } : { categories: [cat], platform } });
      setProject((p) => ({ ...p, content: r.content, platforms: r.platforms, scoring: r.scoring ?? p.scoring }));
      if (cat === "add") setPlatformId(platform);
      toast(r.warning ?? (cat === "add" ? `${platformMeta(platform)?.label} adicionada` : "Novas sugestões geradas"), r.warning ? "info" : "ok");
    } catch (e) { toast((e as Error).message, "err"); }
    setBusy(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Plataforma">
          {project.platforms.map((id) => {
            const m = platformMeta(id)!;
            return (
              <button key={id} role="tab" aria-selected={platformId === id} onClick={() => setPlatformId(id)} className={cn("flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm transition", platformId === id ? "border-white/30 bg-white/[0.09]" : "border-white/10 text-fg-dim hover:bg-white/[0.04]")}>
                <span className="h-2 w-2 rounded-full" style={{ background: m.color }} />{m.label}
              </button>
            );
          })}
        </div>
        {missing.length > 0 && (
          <div className="flex gap-1.5">
            {missing.map((m) => (
              <button key={m.id} onClick={() => regen("add", m.id)} disabled={busy !== null} className="btn btn-ghost btn-sm" aria-label={`Adicionar ${m.label}`}>{busy === m.id ? <Spinner /> : <Plus className="h-3.5 w-3.5" />}{m.short}</button>
            ))}
          </div>
        )}
      </div>
      {content.engine === "local" && <p className="rounded-xl border border-iris/30 bg-iris/10 px-3.5 py-2.5 text-xs leading-relaxed text-fg-dim">Textos gerados pelo <b className="text-fg">motor local básico</b> (sem IA): ajuste antes de publicar. Com a IA configurada, o conteúdo é escrito a partir da análise completa do vídeo.</p>}

      {!c ? <div className="card card-pad text-sm text-fg-dim">Ainda não há conteúdo para esta plataforma.</div> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <CopyButton size="sm" className="btn-ghost !justify-center" label="Copiar título" toastLabel="Título" text={() => c.titles[0]?.text ?? ""} />
            <CopyButton size="sm" className="btn-ghost !justify-center" label="Copiar legenda" toastLabel="Legenda" text={() => (c.captions.find((x) => x.style === "plataforma") ?? c.captions[0])?.text ?? ""} />
            <CopyButton size="sm" className="btn-ghost !justify-center" label="Copiar hashtags" toastLabel="Hashtags" text={() => hashtagLine(c)} />
            <CopyButton size="sm" className="btn-ghost !justify-center" label="Copiar pacote" toastLabel={`Pacote ${meta?.short}`} text={() => platformPackage(c, platformId)} />
          </div>

          <Section icon={<Type className="h-4 w-4 text-ember" />} title="Títulos" hint="Curtos, fiéis ao conteúdo, sem clickbait enganoso" regen={() => regen("titles")} busy={busy === "titles"} copy={() => c.titles.map((t) => t.text).join("\n")}>
            <ul className="divide-y divide-white/[0.06]">
              {c.titles.map((t, i) => (
                <li key={t.text + i} className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                  <span className="num mt-0.5 w-5 shrink-0 text-xs text-fg-mute">{i + 1}</span>
                  <div className="min-w-0 flex-1"><p className="text-[15px] font-medium leading-snug">{t.text}</p><p className="mt-1 flex flex-wrap gap-x-2 text-xs text-fg-mute"><span className="num">{t.text.length} car.</span>{t.rationale && <span>{t.rationale}</span>}</p></div>
                  <CopyButton text={t.text} label="Copiar título" toastLabel="Título" />
                </li>
              ))}
            </ul>
          </Section>

          <Section icon={<MessageSquareText className="h-4 w-4 text-ember" />} title="Legendas" hint={`Estilos diferentes · limite desta plataforma ${platformMeta(platformId) ? "respeitado" : ""}`} regen={() => regen("captions")} busy={busy === "captions"} copy={() => c.captions.map((x) => x.text).join("\n\n")}>
            <ul className="space-y-3">
              {c.captions.map((x, i) => (
                <li key={i} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2"><span className="chip !border-ember/25 !bg-ember/10 !text-fg">{STYLE_LABEL[x.style] ?? x.style}</span><div className="flex items-center"><span className="num text-[11px] text-fg-mute">{x.text.length} car.</span><CopyButton text={x.text} label="Copiar legenda" toastLabel="Legenda" /></div></div>
                  <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-fg-dim">{x.text}</p>
                </li>
              ))}
            </ul>
          </Section>

          <div className="grid gap-3 lg:grid-cols-2">
            <Section icon={<Hash className="h-4 w-4 text-ember" />} title="Hashtags" hint="Nicho + alcance, dentro do limite da plataforma" regen={() => regen("hashtags")} busy={busy === "hashtags"} copy={() => hashtagLine(c)}>
              <div className="space-y-3">
                <div><div className="eyebrow mb-1.5">Do nicho</div><div className="flex flex-wrap gap-1.5">{c.hashtags.niche.map((h) => <CopyChip key={h} text={h} tone="ember" />)}</div></div>
                <div><div className="eyebrow mb-1.5">Alcance mais amplo</div><div className="flex flex-wrap gap-1.5">{c.hashtags.broad.length ? c.hashtags.broad.map((h) => <CopyChip key={h} text={h} />) : <span className="text-xs text-fg-mute">Limite de hashtags da plataforma preenchido pelas do nicho.</span>}</div></div>
              </div>
            </Section>
            <Section icon={<Tags className="h-4 w-4 text-ember" />} title="Tags e palavras-chave" hint={meta && PLATFORMS.length ? "Para busca e descoberta" : ""} regen={() => regen("tags")} busy={busy === "tags"} copy={() => c.tags.join(", ")}>
              <div className="flex flex-wrap gap-1.5">{c.tags.map((t) => <CopyChip key={t} text={t} />)}</div>
            </Section>
          </div>

          <Section icon={<Megaphone className="h-4 w-4 text-ember" />} title="Chamadas para ação (CTA)" regen={() => regen("cta")} busy={busy === "cta"} copy={() => [...c.cta.comments, ...c.cta.share, ...c.cta.interaction].join("\n")}>
            <div className="grid gap-4 sm:grid-cols-3">
              {([["Estimular comentários", c.cta.comments], ["Compartilhamento", c.cta.share], ["Interação", c.cta.interaction]] as const).map(([k, list]) => (
                <div key={k}><div className="eyebrow mb-1.5">{k}</div><ul className="space-y-1">{list.map((x) => <li key={x} className="flex items-start gap-1 text-sm leading-snug text-fg-dim"><span className="flex-1 pt-2.5">{x}</span><CopyButton text={x} toastLabel="CTA" /></li>)}</ul></div>
              ))}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

function CopyChip({ text, tone }: { text: string; tone?: "ember" }) {
  const [done, setDone] = useState(false);
  const { toast } = useToast();
  return (
    <button onClick={async () => { const { copyText } = await import("@/lib/format"); if (await copyText(text)) { setDone(true); toast(`${text} copiado`); setTimeout(() => setDone(false), 1200); } }} className={cn("chip min-h-[34px] cursor-pointer transition hover:border-white/30", tone === "ember" && "!border-ember/30 !bg-ember/10 !text-fg", done && "!border-ok/40 !text-ok")}>{text}</button>
  );
}
