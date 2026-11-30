"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, Check, CircleDashed, Loader2, Minus, RefreshCw, Trash2, X } from "lucide-react";
import type { ProjectDTO } from "@/lib/types";
import { cn, fmtDur } from "@/lib/format";
import { Bar, Spinner } from "../ui/primitives";

export function Processing({ p, onCancel, onRetry, onDelete, busy }: { p: ProjectDTO; onCancel: () => void; onRetry: () => void; onDelete: () => void; busy: boolean }) {
  const active = p.status === "queued" || p.status === "processing";
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [active]);
  const elapsed = (now - p.updatedAt > 0 ? now : p.updatedAt) - p.createdAt;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card card-pad">
        <div className="flex items-start gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-ink-800">
            {active ? <Loader2 className="h-6 w-6 animate-spin text-ember" /> : p.status === "failed" ? <AlertTriangle className="h-6 w-6 text-bad" /> : <X className="h-6 w-6 text-fg-mute" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{p.status === "queued" ? "Na fila de processamento" : p.status === "processing" ? "Analisando seu vídeo" : p.status === "failed" ? "O processamento falhou" : "Processamento cancelado"}</h2>
            <p className="mt-0.5 truncate text-sm text-fg-dim" aria-live="polite">{active ? p.stage || "Aguardando" : p.error ?? "Você pode reprocessar o vídeo quando quiser."}</p>
          </div>
          {active && <span className="num text-sm text-fg-mute">{fmtDur(elapsed / 1000)}</span>}
        </div>
        {active && <div className="mt-5"><div className="mb-1.5 flex justify-between text-xs"><span className="text-fg-mute">Progresso real do pipeline</span><span className="num">{Math.round(p.progress)}%</span></div><Bar value={p.progress} /></div>}
        <div className="mt-5 flex flex-wrap gap-2">
          {active && <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>{busy ? <Spinner /> : <X className="h-4 w-4" />}Cancelar processamento</button>}
          {!active && <button className="btn btn-primary" onClick={onRetry} disabled={busy}>{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}{p.status === "failed" ? "Tentar novamente" : "Reprocessar"}</button>}
          {!active && <button className="btn btn-danger" onClick={onDelete}><Trash2 className="h-4 w-4" />Excluir projeto</button>}
        </div>
      </div>

      <ol className="card divide-y divide-white/[0.05]">
        {p.steps.map((s) => (
          <li key={s.id} className={cn("flex items-start gap-3 px-4 py-3 text-sm sm:px-5", s.status === "pending" && "opacity-45")}>
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center">
              {s.status === "done" ? <Check className="h-4 w-4 text-ok" /> : s.status === "running" ? <Loader2 className="h-4 w-4 animate-spin text-ember" /> : s.status === "error" ? <AlertTriangle className="h-4 w-4 text-bad" /> : s.status === "skipped" ? <Minus className="h-4 w-4 text-fg-mute" /> : <CircleDashed className="h-4 w-4 text-fg-mute" />}
            </span>
            <div className="min-w-0 flex-1"><div className={cn(s.status === "running" && "font-medium")}>{s.label}</div>{s.detail && <div className={cn("mt-0.5 text-xs", s.status === "error" ? "text-bad" : "text-fg-mute")}>{s.detail}</div>}</div>
            {s.ms !== undefined && s.status === "done" && <span className="num text-[11px] text-fg-mute">{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toFixed(1)} s`}</span>}
          </li>
        ))}
      </ol>
      {active && <p className="text-center text-xs text-fg-mute">Pode fechar esta página: o processamento continua em segundo plano e o projeto aparece na sua biblioteca.</p>}
    </div>
  );
}
