"use client";
import { useRef } from "react";
import type { Analysis, Signals } from "@/lib/types";
import { fmtTime } from "@/lib/format";

/** Linha do tempo com DADOS REAIS: loudness por segundo, silêncios, cortes de cena, momentos-chave e riscos. */
export function Timeline({ duration, signals, analysis, onSeek }: { duration: number; signals: Signals; analysis: Analysis | null; onSeek: (t: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const W = 1000, H = 130, top = 14, base = 100;
  const x = (t: number) => (t / duration) * W;
  const tl = signals.audio?.loudnessTimeline ?? [];
  const y = (l: number) => base - Math.max(0, Math.min(1, (l + 60) / 50)) * (base - top);
  const path = tl.length ? `M0,${base} ` + tl.map((l, i) => `L${x(i + 0.5).toFixed(1)},${y(l).toFixed(1)}`).join(" ") + ` L${W},${base} Z` : "";
  const moments = analysis?.engine === "ai" ? analysis.keyMoments : [];
  const risks = analysis?.engine === "ai" ? analysis.dropoffRisks : [];
  const ticks = 5;
  function click(e: React.MouseEvent) {
    const r = ref.current!.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration)));
  }
  return (
    <div className="card card-pad">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Linha do tempo do vídeo</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-mute">
          <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-ember/70" />volume</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-bad/40" />silêncio</span>
          <span className="flex items-center gap-1.5"><i className="h-3 w-0.5 bg-iris" />corte de cena</span>
          {moments.length > 0 && <span className="flex items-center gap-1.5"><i className="h-2 w-2 rotate-45 bg-amber2" />momento-chave</span>}
          {risks.length > 0 && <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-bad" />risco de abandono</span>}
        </div>
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[130px] w-full cursor-pointer touch-manipulation rounded-lg bg-ink-850" onClick={click} role="img" aria-label="Linha do tempo com volume, silêncios e cortes de cena. Clique para ir ao instante.">
        <defs><linearGradient id="vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff5a3c" stopOpacity=".85" /><stop offset="1" stopColor="#ffb547" stopOpacity=".15" /></linearGradient></defs>
        {Array.from({ length: ticks + 1 }, (_, i) => <line key={i} x1={(W / ticks) * i} x2={(W / ticks) * i} y1={top} y2={base} stroke="rgba(255,255,255,.05)" />)}
        {signals.audio?.silence.map((s, i) => <rect key={i} x={x(s.start)} width={Math.max(2, x(Math.min(s.end, duration)) - x(s.start))} y={top} height={base - top} fill="rgba(255,93,115,.22)" />)}
        {path && <path d={path} fill="url(#vol)" />}
        {signals.cuts.map((c, i) => <line key={i} x1={x(c.t)} x2={x(c.t)} y1={top} y2={base} stroke="#8f82ff" strokeWidth={1 + c.score * 2} opacity={0.5 + c.score * 0.5} vectorEffect="non-scaling-stroke" />)}
        {moments.map((m, i) => <path key={i} d={`M${x(m.time)},${base + 4} l7,7 l-7,7 l-7,-7 z`} fill="#ffb547" transform="scale(1)" />)}
        {risks.map((r, i) => <circle key={i} cx={x(r.time)} cy={top - 4} r="5" fill="#ff5d73" />)}
      </svg>
      <div className="num mt-1.5 flex justify-between text-[11px] text-fg-mute">{Array.from({ length: ticks + 1 }, (_, i) => <span key={i}>{fmtTime((duration / ticks) * i)}</span>)}</div>
      {!signals.audio && <p className="mt-2 text-xs text-fg-mute">Vídeo sem áudio — apenas os cortes de cena são exibidos.</p>}
    </div>
  );
}
