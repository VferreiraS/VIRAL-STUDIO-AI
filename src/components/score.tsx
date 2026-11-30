import { cn } from "@/lib/format";

const color = (v: number) => (v >= 75 ? "#3ddc97" : v >= 60 ? "#9bdc5a" : v >= 40 ? "#ffc24b" : "#ff5d73");

export function MiniScore({ value }: { value: number }) {
  return (
    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-semibold num" style={{ background: `conic-gradient(${color(value)} ${value * 3.6}deg, rgba(255,255,255,.08) 0)` }} aria-label={`Pontuação ${value}`}>
      <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-ink-900">{value}</span>
    </div>
  );
}

/** Medidor com 60 marcas de escala — "mostrador de estúdio". */
export function ScoreGauge({ value, band, size = 220 }: { value: number; band: string; size?: number }) {
  const R = 92, C = 2 * Math.PI * R;
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  const c = color(value);
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }} role="img" aria-label={`Viral Potential Score ${value} de 100, ${band}`}>
      <svg viewBox="0 0 220 220" className="h-full w-full -rotate-90">
        {ticks.map((i) => {
          const a = (i / 60) * Math.PI * 2;
          const on = (i / 60) * 100 < value;
          return <line key={i} x1={110 + Math.cos(a) * 104} y1={110 + Math.sin(a) * 104} x2={110 + Math.cos(a) * (i % 5 === 0 ? 96 : 99)} y2={110 + Math.sin(a) * (i % 5 === 0 ? 96 : 99)} stroke={on ? c : "rgba(255,255,255,.12)"} strokeWidth={i % 5 === 0 ? 2.4 : 1.4} strokeLinecap="round" />;
        })}
        <circle cx="110" cy="110" r={R - 14} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="10" />
        <circle cx="110" cy="110" r={R - 14} fill="none" stroke={c} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(value / 100) * 2 * Math.PI * (R - 14)} ${C}`} style={{ filter: `drop-shadow(0 0 10px ${c}66)`, transition: "stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <div className="num text-[56px] font-semibold leading-none tracking-tighter" style={{ color: c }}>{value}</div>
        <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-fg-mute">de 100</div>
      </div>
    </div>
  );
}
export { cn };
