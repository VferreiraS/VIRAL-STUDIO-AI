"use client";
import { CheckCircle2, CircleAlert, CircleX, Lightbulb } from "lucide-react";
import type { ProjectDTO } from "@/lib/types";
import { cn } from "@/lib/format";
import { platformMeta } from "@/lib/platforms-meta";
import { Bar, toneOf } from "../ui/primitives";

export type RulesLite = { lastReviewed: string; platforms: Record<string, { style: string; tips: string[]; aspect: string; idealDuration: [number, number]; maxDuration: number; hashtags: { min: number; max: number }; captionMax: number; titleMax: number }> };

export function PlatformSection({ p, platformId, rules }: { p: ProjectDTO; platformId: string; rules: RulesLite }) {
  const rule = rules.platforms[platformId];
  const fit = p.scoring?.platformFit[platformId];
  const content = p.content?.byPlatform[platformId];
  const m = platformMeta(platformId);
  if (!rule || !m) return null;
  const Icon = { ok: CheckCircle2, warn: CircleAlert, fail: CircleX };
  const tone = { ok: "text-ok", warn: "text-warn", fail: "text-bad" };
  return (
    <div className="card card-pad space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div><h3 className="flex items-center gap-2 text-base font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />Recomendações para {m.label}</h3><p className="mt-1 text-xs text-fg-mute">Regras revisadas em {rules.lastReviewed} — plataformas mudam com frequência; confirme no app antes de publicar.</p></div>
        {fit && <div className="text-right"><div className="num text-2xl font-semibold leading-none">{fit.score}</div><div className="mt-1 text-[10px] uppercase tracking-wider text-fg-mute">compatibilidade</div></div>}
      </div>
      {fit && <Bar value={fit.score} tone={toneOf(fit.score)} />}
      <p className="text-sm leading-relaxed text-fg-dim">{rule.style}</p>

      {fit && (
        <div>
          <h4 className="eyebrow mb-2">Verificação do arquivo</h4>
          <ul className="grid gap-2 sm:grid-cols-2">
            {fit.checks.map((c) => {
              const I = Icon[c.status];
              return <li key={c.id} className="flex gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-[13px] leading-snug"><I className={cn("mt-0.5 h-4 w-4 shrink-0", tone[c.status])} /><span><b className="font-medium">{c.label}.</b> <span className="text-fg-dim">{c.detail}</span></span></li>;
            })}
          </ul>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h4 className="eyebrow mb-2 flex items-center gap-1.5"><Lightbulb className="h-3 w-3 text-amber2" />Recomendações{p.content?.engine === "ai" ? " para este vídeo" : ""}</h4>
          <ul className="space-y-2 text-sm leading-relaxed text-fg-dim">{(content?.recommendations?.length ? content.recommendations : rule.tips).map((t) => <li key={t} className="flex gap-2"><span className="text-ember">•</span>{t}</li>)}</ul>
          {content?.formatNotes?.length ? <ul className="mt-3 space-y-1.5 text-[13px] text-fg-mute">{content.formatNotes.map((t) => <li key={t}>↳ {t}</li>)}</ul> : null}
        </div>
        <div>
          <h4 className="eyebrow mb-2">Limites e boas práticas</h4>
          <dl className="grid grid-cols-2 gap-2 text-[13px]">
            {[["Proporção", rule.aspect], ["Duração ideal", `${rule.idealDuration[0]}–${rule.idealDuration[1]} s`], ["Duração máxima", `${rule.maxDuration >= 120 ? Math.round(rule.maxDuration / 60) + " min" : rule.maxDuration + " s"}`], ["Hashtags", `${rule.hashtags.min}–${rule.hashtags.max}`], ["Legenda", `até ${rule.captionMax}`], ["Título", rule.titleMax ? `até ${rule.titleMax}` : "sem campo"]].map(([k, v]) => <div key={k} className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2"><dt className="text-[10.5px] uppercase tracking-wider text-fg-mute">{k}</dt><dd className="num mt-0.5">{v}</dd></div>)}
          </dl>
          <ul className="mt-3 space-y-1.5 text-[13px] leading-snug text-fg-dim">{rule.tips.map((t) => <li key={t} className="flex gap-2"><span className="text-fg-mute">–</span>{t}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}
