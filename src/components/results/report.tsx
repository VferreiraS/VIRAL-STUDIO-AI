"use client";
import { useState } from "react";
import { AlertTriangle, Eye, FileText, Mic, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import type { ProjectDTO } from "@/lib/types";
import { fmtTime } from "@/lib/format";

const Time = ({ t, onSeek }: { t: number; onSeek: (t: number) => void }) => (
  <button onClick={() => onSeek(t)} className="num shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-fg-dim hover:border-ember/50 hover:text-fg" aria-label={`Ir para ${fmtTime(t)}`}>{fmtTime(t)}</button>
);
const Chips = ({ items }: { items: string[] }) => (items.length ? <div className="flex flex-wrap gap-1.5">{items.map((x) => <span key={x} className="chip">{x}</span>)}</div> : null);
const Block = ({ icon, title, children }: { icon?: React.ReactNode; title: string; children: React.ReactNode }) => (
  <div><h4 className="eyebrow mb-2 flex items-center gap-1.5">{icon}{title}</h4><div className="text-sm leading-relaxed text-fg-dim">{children}</div></div>
);

export function Report({ p, onSeek }: { p: ProjectDTO; onSeek: (t: number) => void }) {
  const a = p.analysis!, t = p.transcript, sig = p.signals;
  const [showTr, setShowTr] = useState(false);
  const local = a.engine === "local";
  const na = (v: string) => (/sem IA|não avaliado/.test(v) ? <span className="text-fg-mute">requer IA</span> : v);

  return (
    <div className="space-y-4">
      <div className="card card-pad space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-semibold"><FileText className="h-4 w-4 text-fg-mute" />Relatório de análise</h3>
          <span className={`chip ${local ? "" : "!border-iris/30 !bg-iris/10 !text-iris"}`}><Sparkles className="h-3 w-3" />{local ? "Motor local (sem IA)" : `IA · ${a.model ?? ""}`}</span>
        </div>
        <p className="text-[15px] leading-relaxed">{a.summary}</p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[["Assunto", a.mainSubject], ["Nicho", a.niche], ["Público", a.audience], ["Tom", a.tone], ["Estilo", a.style]].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"><dt className="eyebrow">{k}</dt><dd className="mt-1 text-[13px] leading-snug">{na(v)}</dd></div>
          ))}
        </dl>
        <div className="grid gap-5 lg:grid-cols-2">
          {a.events.length > 0 && <Block title="Acontecimentos principais"><ol className="list-decimal space-y-1 pl-4">{a.events.map((e) => <li key={e}>{e}</li>)}</ol></Block>}
          {a.curiosityElements.length > 0 && <Block title="O que desperta curiosidade"><ul className="list-disc space-y-1 pl-4">{a.curiosityElements.map((e) => <li key={e}>{e}</li>)}</ul></Block>}
          {a.keyMoments.length > 0 && <Block title="Momentos mais interessantes"><ul className="space-y-2">{a.keyMoments.map((m) => <li key={m.time + m.label} className="flex gap-2.5"><Time t={m.time} onSeek={onSeek} /><span><b className="font-medium text-fg">{m.label}</b> — {m.why}</span></li>)}</ul></Block>}
          {a.dropoffRisks.length > 0 && <Block icon={<AlertTriangle className="h-3 w-3 text-warn" />} title="Possíveis pontos de abandono"><ul className="space-y-2">{a.dropoffRisks.map((m) => <li key={m.time + m.reason} className="flex gap-2.5"><Time t={m.time} onSeek={onSeek} /><span>{m.reason}</span></li>)}</ul></Block>}
          {a.retentionAnalysis && <Block title="Potencial de retenção"><p>{a.retentionAnalysis}</p></Block>}
        </div>
      </div>

      {(a.scenes.length > 0 || a.objects.length > 0 || a.onScreenText.length > 0 || a.people.length > 0) && (
        <div className="card card-pad space-y-5">
          <h3 className="flex items-center gap-2 text-base font-semibold"><Eye className="h-4 w-4 text-fg-mute" />Análise visual</h3>
          {a.scenes.length > 0 && <Block title="Cenas identificadas"><ul className="space-y-2">{a.scenes.map((s, i) => <li key={i} className="flex gap-2.5"><Time t={s.start} onSeek={onSeek} /><span><span className="num text-fg-mute">{fmtTime(s.start)}–{fmtTime(s.end)}</span> · {s.description}</span></li>)}</ul></Block>}
          <div className="grid gap-5 sm:grid-cols-2">
            {a.people.length > 0 && <Block title="Pessoas"><Chips items={a.people} /></Block>}
            {a.objects.length > 0 && <Block title="Objetos e elementos"><Chips items={a.objects} /></Block>}
          </div>
          {a.onScreenText.length > 0 && <Block title={`Texto detectado na imagem${p.steps.some((x) => x.id === "ocr" && x.status === "done") ? " (OCR local)" : ""}`}><ul className="space-y-1.5">{a.onScreenText.map((o, i) => <li key={i} className="flex items-center gap-2.5"><Time t={o.time} onSeek={onSeek} /><q className="text-fg">{o.text}</q></li>)}</ul></Block>}
        </div>
      )}

      {sig && sig.frames.length > 0 && p.files.thumb && !p.filesExpired && (
        <div className="card card-pad">
          <h3 className="text-base font-semibold">Quadros analisados</h3>
          <p className="mt-1 text-xs text-fg-mute">Amostra distribuída ao longo do vídeo inteiro (início, trechos uniformes e mudanças de cena) — não apenas o primeiro quadro.</p>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {sig.frames.map((f, i) => (
              <button key={f.name} onClick={() => onSeek(f.t)} className="group relative shrink-0 overflow-hidden rounded-lg border border-white/10" aria-label={`Quadro em ${fmtTime(f.t)}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/projects/${p.id}/media/frame?i=${i}`} alt={`Quadro ${i + 1}`} loading="lazy" className="h-28 w-auto object-cover transition group-hover:scale-105" />
                <span className="num absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px]">{fmtTime(f.t)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="card card-pad space-y-4">
        <h3 className="flex items-center gap-2 text-base font-semibold"><Mic className="h-4 w-4 text-fg-mute" />Áudio e fala</h3>
        {sig?.audio ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["Loudness", sig.audio.integratedLufs !== null ? `${sig.audio.integratedLufs.toFixed(1)} LUFS` : "–"], ["Silêncio", `${(sig.audio.silenceRatio * 100).toFixed(0)}%`], ["Variação", sig.audio.loudnessRange !== null ? `${sig.audio.loudnessRange.toFixed(1)} LU` : "–"], ["Pico real", sig.audio.truePeakDb !== null ? `${sig.audio.truePeakDb.toFixed(1)} dB` : "–"]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"><div className="eyebrow">{k}</div><div className="num mt-1 text-lg font-semibold">{v}</div></div>
            ))}
          </div>
        ) : <p className="text-sm text-fg-mute">Este vídeo não possui áudio.</p>}
        {t && t.status === "ok" ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="chip">Idioma: {t.language?.toUpperCase()}</span><span className="chip num">{t.wordCount} palavras</span><span className="chip num">{t.wordsPerMinute.toFixed(0)} palavras/min</span>{t.provider && <span className="chip text-fg-mute">{t.provider}</span>}</div>
            {t.keywords.length > 0 && <Block title="Palavras-chave da fala"><div className="flex flex-wrap gap-1.5">{t.keywords.map((k) => <span key={k.term} className="chip !border-ember/25 !bg-ember/10 !text-fg">{k.term}<span className="num text-fg-mute">×{k.count}</span></span>)}</div></Block>}
            <button className="btn btn-ghost btn-sm" onClick={() => setShowTr(!showTr)}>{showTr ? "Ocultar transcrição" : "Ver transcrição com tempos"}</button>
            {showTr && <ul className="max-h-[360px] space-y-2 overflow-y-auto rounded-xl border border-white/[0.07] bg-ink-850 p-3 text-sm">{t.segments.map((s, i) => <li key={i} className="flex gap-2.5"><Time t={s.start} onSeek={onSeek} /><span className="text-fg-dim">{s.text}</span></li>)}</ul>}
          </>
        ) : (
          <p className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-sm text-fg-dim">{t?.message ?? "Transcrição indisponível."}</p>
        )}
      </div>
    </div>
  );
}

export function StrengthsWeaknesses({ p }: { p: ProjectDTO }) {
  const crit = p.scoring!.criteria;
  const pick = (k: "strengths" | "weaknesses") => crit.flatMap((c) => c[k].slice(0, 2).map((t) => ({ t, c: c.label }))).slice(0, 8);
  const S = pick("strengths"), W = pick("weaknesses");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="card card-pad"><h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-ok"><ThumbsUp className="h-4 w-4" />Pontos fortes</h3>
        {S.length ? <ul className="space-y-2.5 text-sm">{S.map((x, i) => <li key={i} className="leading-snug"><span className="text-fg">{x.t}</span><span className="ml-1.5 text-[11px] text-fg-mute">· {x.c}</span></li>)}</ul> : <p className="text-sm text-fg-mute">Nenhum destaque identificado ainda.</p>}</div>
      <div className="card card-pad"><h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-warn"><ThumbsDown className="h-4 w-4" />Precisa melhorar</h3>
        {W.length ? <ul className="space-y-2.5 text-sm">{W.map((x, i) => <li key={i} className="leading-snug"><span className="text-fg">{x.t}</span><span className="ml-1.5 text-[11px] text-fg-mute">· {x.c}</span></li>)}</ul> : <p className="text-sm text-fg-mute">Nada crítico encontrado.</p>}</div>
    </div>
  );
}
