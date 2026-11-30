"use client";
import { useState } from "react";
import { ChevronDown, Info, Lightbulb, Gauge, ThumbsDown, ThumbsUp } from "lucide-react";
import type { Criterion, Scoring } from "@/lib/types";
import { cn } from "@/lib/format";
import { Bar, Dialog, toneOf } from "../ui/primitives";
import { ScoreGauge } from "../score";

const SRC: Record<Criterion["source"], [string, string]> = {
  measured: ["Medido", "text-ok border-ok/30 bg-ok/10"], ai: ["IA", "text-iris border-iris/30 bg-iris/10"],
  blend: ["Medido + IA", "text-amber2 border-amber2/30 bg-amber2/10"], estimated: ["Estimado", "text-fg-mute border-white/15 bg-white/5"],
};

function CriterionCard({ c }: { c: Criterion }) {
  const [open, setOpen] = useState(false);
  const [lbl, cls] = SRC[c.source];
  return (
    <div className="card overflow-hidden">
      <button className="w-full p-4 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><div className="text-sm font-medium leading-snug">{c.label}</div><div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]"><span className={cn("rounded-full border px-1.5 py-0.5 font-medium", cls)}>{lbl}</span><span className="text-fg-mute">peso {c.weight}% · confiança {c.confidence}</span></div></div>
          <div className="flex items-center gap-2"><span className="num text-2xl font-semibold leading-none">{c.score}</span><ChevronDown className={cn("h-4 w-4 text-fg-mute transition", open && "rotate-180")} /></div>
        </div>
        <Bar value={c.score} tone={toneOf(c.score)} className="mt-3" />
      </button>
      {open && (
        <div className="space-y-3.5 border-t border-white/[0.06] p-4 text-[13px] leading-relaxed animate-rise">
          {c.measures.length > 0 && <div><div className="eyebrow mb-1.5 flex items-center gap-1.5"><Gauge className="h-3 w-3" />Como foi calculado</div><ul className="space-y-1 text-fg-dim">{c.measures.map((m) => <li key={m} className="num text-[12px]">• {m}</li>)}</ul></div>}
          {c.strengths.length > 0 && <div><div className="eyebrow mb-1.5 flex items-center gap-1.5 text-ok"><ThumbsUp className="h-3 w-3" />Pontos fortes</div><ul className="space-y-1 text-fg-dim">{c.strengths.map((m) => <li key={m}>• {m}</li>)}</ul></div>}
          {c.weaknesses.length > 0 && <div><div className="eyebrow mb-1.5 flex items-center gap-1.5 text-warn"><ThumbsDown className="h-3 w-3" />Pontos a melhorar</div><ul className="space-y-1 text-fg-dim">{c.weaknesses.map((m) => <li key={m}>• {m}</li>)}</ul></div>}
          {c.improvements.length > 0 && <div><div className="eyebrow mb-1.5 flex items-center gap-1.5 text-amber2"><Lightbulb className="h-3 w-3" />Como melhorar</div><ul className="space-y-1 text-fg-dim">{c.improvements.map((m) => <li key={m}>• {m}</li>)}</ul></div>}
        </div>
      )}
    </div>
  );
}

export function ScoreHeader({ s, primaryLabel }: { s: Scoring; primaryLabel: string }) {
  const [info, setInfo] = useState(false);
  return (
    <div className="card card-pad flex h-full flex-col">
      <div className="flex items-center justify-between"><span className="eyebrow">Viral Potential Score</span><button className="btn btn-quiet btn-sm -mr-2" onClick={() => setInfo(true)}><Info className="h-4 w-4" />Como calculamos</button></div>
      <div className="my-4"><ScoreGauge value={s.total} band={s.band} /></div>
      <div className="text-center"><div className="text-xl font-semibold">{s.band}</div><div className="mt-0.5 text-xs text-fg-mute">referência: {primaryLabel}</div></div>
      {s.engine === "local" && <p className="mt-4 rounded-xl border border-iris/30 bg-iris/10 px-3 py-2.5 text-xs leading-relaxed text-fg-dim"><b className="text-fg">Nota parcial.</b> Sem IA multimodal, gancho, interesse e compartilhamento ficam estimados/neutros. Configure a IA e reanalise para a avaliação completa.</p>}
      <ul className="mt-5 space-y-2.5 border-t border-white/[0.06] pt-4">
        {s.criteria.map((c) => (
          <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-[12px]"><span className="truncate text-fg-dim">{c.label}</span><span className="num">{c.score}</span><Bar value={c.score} tone={toneOf(c.score)} className="col-span-2 !h-1" /></li>
        ))}
      </ul>
      <p className="mt-auto pt-4 text-[11px] leading-relaxed text-fg-mute">{s.disclaimer}</p>
      <Dialog open={info} onClose={() => setInfo(false)} title="Como o score é calculado" footer={<button className="btn btn-primary" onClick={() => setInfo(false)}>Entendi</button>}>
        <p className="leading-relaxed">{s.method}</p>
        <ul className="mt-4 space-y-1.5">{s.criteria.map((c) => <li key={c.id} className="flex justify-between gap-3 border-b border-white/[0.05] pb-1.5 text-[13px]"><span>{c.label}</span><span className="num text-fg-mute">{c.weight}% · {SRC[c.source][0]}</span></li>)}</ul>
        <p className="mt-4 text-xs text-fg-mute">{s.disclaimer}</p>
      </Dialog>
    </div>
  );
}

export function CriteriaGrid({ s }: { s: Scoring }) {
  return <div className="grid gap-3 sm:grid-cols-2">{s.criteria.map((c) => <CriterionCard key={c.id} c={c} />)}</div>;
}

export function TopImprovements({ s }: { s: Scoring }) {
  if (!s.topImprovements.length) return <div className="card card-pad text-sm text-fg-dim">Nenhum ajuste relevante identificado — ótimo trabalho.</div>;
  return (
    <div className="card card-pad">
      <h3 className="flex items-center gap-2 text-base font-semibold"><Lightbulb className="h-4 w-4 text-amber2" />O que mais elevaria a nota</h3>
      <p className="mt-1 text-xs text-fg-mute">Ganho máximo possível no score geral se o critério chegasse a 100 (ordenado por impacto).</p>
      <ol className="mt-4 space-y-3">
        {s.topImprovements.map((t, i) => (
          <li key={t.criterion} className="flex gap-3">
            <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-xs">{i + 1}</span>
            <div className="min-w-0 text-sm"><div className="flex flex-wrap items-center gap-2"><b className="font-medium">{t.criterion}</b><span className="chip !py-0 text-ok">até +{t.gain.toFixed(1)} pts</span></div><p className="mt-0.5 leading-relaxed text-fg-dim">{t.tip}</p></div>
          </li>
        ))}
      </ol>
    </div>
  );
}
