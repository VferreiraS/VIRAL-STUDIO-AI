"use client";
import { useEffect, useRef } from "react";
import { X, Loader2 } from "lucide-react";
import { cn } from "@/lib/format";
import { platformMeta } from "@/lib/platforms-meta";

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden />;

export function PlatformDot({ id, label = true }: { id: string; label?: boolean }) {
  const p = platformMeta(id);
  if (!p) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fg-dim">
      <span className="h-2 w-2 rounded-full" style={{ background: p.color, boxShadow: `0 0 10px ${p.color}88` }} />
      {label && p.short}
    </span>
  );
}

export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(520px,calc(100vw-24px))] rounded-xl2 border border-white/10 bg-ink-850 p-0 text-fg shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm max-sm:mb-0 max-sm:rounded-b-none"
    >
      {open && (
        <div className="p-5">
          <div className="mb-3 flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button aria-label="Fechar" onClick={onClose} className="btn btn-quiet btn-icon -mr-2 -mt-2"><X className="h-5 w-5" /></button>
          </div>
          <div className="text-sm text-fg-dim">{children}</div>
          {footer && <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Bar({ value, tone = "ember", className }: { value: number; tone?: "ember" | "iris" | "ok" | "warn" | "bad"; className?: string }) {
  const bg = { ember: "linear-gradient(90deg,#ff5a3c,#ffb547)", iris: "linear-gradient(90deg,#8f82ff,#c0b8ff)", ok: "linear-gradient(90deg,#2fbf81,#3ddc97)", warn: "linear-gradient(90deg,#ff9f1c,#ffc24b)", bad: "linear-gradient(90deg,#e0364f,#ff5d73)" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: bg }} />
    </div>
  );
}
export const toneOf = (score: number): "ok" | "warn" | "bad" => (score >= 70 ? "ok" : score >= 45 ? "warn" : "bad");

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    queued: ["Na fila", "border-iris/30 bg-iris/10 text-iris"],
    processing: ["Processando", "border-amber2/30 bg-amber2/10 text-amber2"],
    done: ["Concluído", "border-ok/30 bg-ok/10 text-ok"],
    failed: ["Falhou", "border-bad/30 bg-bad/10 text-bad"],
    cancelled: ["Cancelado", "border-white/15 bg-white/5 text-fg-dim"],
  };
  const [label, cls] = map[status] ?? [status, ""];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", cls)}>
      {(status === "processing" || status === "queued") && <span className="h-1.5 w-1.5 animate-pulseRing rounded-full bg-current" />}
      {label}
    </span>
  );
}

export function Empty({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-fg-mute">{icon}</div>
      <h3 className="text-base font-semibold">{title}</h3>
      <div className="max-w-sm text-sm text-fg-dim">{children}</div>
    </div>
  );
}
