"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, FileVideo, Film, Sparkles, UploadCloud, X } from "lucide-react";
import { api, cn, fmtBytes, fmtDur } from "@/lib/format";
import { EXTENSIONS, PLATFORMS } from "@/lib/platforms-meta";
import { Bar, Spinner } from "./ui/primitives";

type Limits = { maxUploadBytes: number; maxDurationSec: number; chunkBytes: number };
type Picked = { file: File; url: string; duration?: number; width?: number; height?: number; previewFailed?: boolean };
type Phase = "idle" | "uploading" | "finalizing" | "error";

const DEFAULT_LIMITS: Limits = { maxUploadBytes: 2048 * 1024 * 1024, maxDurationSec: 3600, chunkBytes: 8 * 1024 * 1024 };
const extOf = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function UploadPanel({ defaultPlatform, quick = false }: { defaultPlatform: string; quick?: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploadIdRef = useRef<string | null>(null);
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState({ sent: 0, speed: 0 });
  const [name, setName] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([defaultPlatform]);
  const [instructions, setInstructions] = useState("");

  useEffect(() => { api<{ limits: Limits }>("/api/system").then((s) => setLimits(s.limits)).catch(() => {}); }, []);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  const validate = useCallback((f: File): string | null => {
    const ext = extOf(f.name);
    if (!EXTENSIONS.includes(ext)) return `Formato ".${ext || "?"}" não suportado. Use ${EXTENSIONS.slice(0, 6).map((e) => e.toUpperCase()).join(", ")} e similares.`;
    if (f.type && !f.type.startsWith("video/") && f.type !== "application/octet-stream" && f.type !== "") return "Este arquivo não parece ser um vídeo.";
    if (f.size === 0) return "O arquivo está vazio.";
    if (f.size > limits.maxUploadBytes) return `Arquivo grande demais (${fmtBytes(f.size)}). O limite é ${fmtBytes(limits.maxUploadBytes)}.`;
    return null;
  }, [limits]);

  const startUpload = useCallback(async (p: Picked, opts: { name: string; platforms: string[]; instructions: string }) => {
    setPhase("uploading");
    setError("");
    setProgress({ sent: 0, speed: 0 });
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const init = await api<{ id: string; chunkSize: number }>("/api/uploads", { method: "POST", json: { filename: p.file.name, size: p.file.size }, signal: ac.signal });
      uploadIdRef.current = init.id;
      let offset = 0;
      const t0 = Date.now();
      while (offset < p.file.size) {
        const end = Math.min(offset + init.chunkSize, p.file.size);
        const blob = p.file.slice(offset, end); // fatia sob demanda: o arquivo inteiro nunca é lido em memória
        let attempt = 0;
        for (;;) {
          try {
            const res = await fetch(`/api/uploads/${init.id}`, { method: "PUT", body: blob, headers: { "x-upload-offset": String(offset), "Content-Type": "application/octet-stream" }, signal: ac.signal, credentials: "same-origin" });
            if (res.status === 409) { // servidor já tem mais/menos bytes: retoma do ponto dele
              const j = await res.json();
              if (typeof j.received === "number" && j.received !== offset) { offset = j.received; break; }
            }
            if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Falha no envio (${res.status})`);
            offset = end;
            break;
          } catch (e) {
            if (ac.signal.aborted) throw e;
            if (++attempt >= 4) throw new Error("A conexão caiu durante o envio. Verifique a internet e tente novamente.");
            await sleep(800 * attempt);
          }
        }
        const el = (Date.now() - t0) / 1000;
        setProgress({ sent: offset, speed: el > 0 ? offset / el : 0 });
      }
      setPhase("finalizing");
      const done = await api<{ projectId: string }>(`/api/uploads/${init.id}/complete`, { method: "POST", json: { name: opts.name || undefined, platforms: opts.platforms, instructions: opts.instructions || undefined }, signal: ac.signal });
      router.push(`/projects/${done.projectId}`);
    } catch (e) {
      if (ac.signal.aborted) { setPhase("idle"); return; }
      setError((e as Error).message);
      setPhase("error");
      if (uploadIdRef.current) fetch(`/api/uploads/${uploadIdRef.current}`, { method: "DELETE" }).catch(() => {});
    }
  }, [router]);

  const onFile = useCallback((f: File | undefined | null) => {
    if (!f) return;
    const v = validate(f);
    if (v) { setError(v); setPhase("error"); setPicked(null); return; }
    setError("");
    setPhase("idle");
    const url = URL.createObjectURL(f);
    const next: Picked = { file: f, url };
    setPicked(next);
    setName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.muted = true;
    probe.onloadedmetadata = () => {
      const d = probe.duration;
      if (Number.isFinite(d) && d > limits.maxDurationSec) { setError(`Vídeo longo demais (${Math.round(d / 60)} min). O limite é ${Math.round(limits.maxDurationSec / 60)} min.`); setPhase("error"); setPicked(null); return; }
      setPicked((c) => (c && c.url === url ? { ...c, duration: d, width: probe.videoWidth, height: probe.videoHeight } : c));
    };
    probe.onerror = () => setPicked((c) => (c && c.url === url ? { ...c, previewFailed: true } : c));
    probe.src = url;
    if (quick) void startUpload(next, { name: "", platforms: [defaultPlatform], instructions: "" });
  }, [validate, limits.maxDurationSec, quick, startUpload, defaultPlatform]);

  function cancel() {
    abortRef.current?.abort();
    if (uploadIdRef.current) fetch(`/api/uploads/${uploadIdRef.current}`, { method: "DELETE" }).catch(() => {});
    setPhase("idle");
    if (quick) setPicked(null);
  }
  const reset = () => { setPicked(null); setError(""); setPhase("idle"); if (inputRef.current) inputRef.current.value = ""; };
  const busy = phase === "uploading" || phase === "finalizing";
  const pct = picked ? (progress.sent / picked.file.size) * 100 : 0;
  const eta = progress.speed > 0 && picked ? (picked.file.size - progress.sent) / progress.speed : 0;

  const input = (
    <input ref={inputRef} type="file" accept="video/*,.mkv,.mov,.mp4,.webm,.avi,.ts,.mpg,.mpeg,.3gp,.m4v,.flv,.wmv" className="sr-only" tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} />
  );

  // ── sem arquivo: dropzone ──
  if (!picked) {
    return (
      <div>
        {input}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
          className={cn("group relative flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-xl2 border border-dashed px-6 text-center transition", quick ? "min-h-[190px] py-8" : "min-h-[320px] py-12", drag ? "border-ember bg-ember/10" : "border-white/15 bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.04]")}
        >
          <span className={cn("grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-ink-800 transition group-hover:-translate-y-0.5", drag && "border-ember/60")}>
            <UploadCloud className="h-6 w-6 text-ember" />
          </span>
          <span className="text-base font-semibold">{drag ? "Solte o vídeo aqui" : "Arraste um vídeo ou toque para escolher"}</span>
          <span className="max-w-md text-[13px] leading-relaxed text-fg-mute">MP4, MOV, WEBM, MKV e outros · até {fmtBytes(limits.maxUploadBytes)} · {Math.round(limits.maxDurationSec / 60)} min. No celular, escolha direto da galeria.</span>
        </button>
        {error && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      </div>
    );
  }

  // ── com arquivo ──
  return (
    <div className={cn("grid gap-5", !quick && "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
      {input}
      <div className="card overflow-hidden">
        <div className="relative grid place-items-center bg-black">
          {picked.previewFailed ? (
            <div className="grid aspect-video w-full place-items-center gap-2 p-6 text-center text-sm text-fg-mute"><Film className="h-8 w-8" />Pré-visualização indisponível neste navegador (codec/formato).<br />O arquivo ainda pode ser analisado normalmente.</div>
          ) : (
            <video src={picked.url} controls playsInline preload="metadata" className="max-h-[420px] w-full" />
          )}
        </div>
        <div className="flex items-center gap-3 p-4">
          <FileVideo className="h-5 w-5 shrink-0 text-fg-mute" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{picked.file.name}</div>
            <div className="num mt-0.5 flex flex-wrap gap-x-3 text-xs text-fg-mute">
              <span>{fmtBytes(picked.file.size)}</span>
              <span>{picked.duration ? fmtDur(picked.duration) : "…"}</span>
              {picked.width ? <span>{picked.width}×{picked.height}</span> : null}
              <span className="uppercase">{extOf(picked.file.name)}</span>
            </div>
          </div>
          {!busy && <button className="btn btn-quiet btn-icon" aria-label="Remover arquivo" onClick={reset}><X className="h-4 w-4" /></button>}
        </div>
        {busy && (
          <div className="border-t border-white/[0.06] p-4">
            <div className="mb-2 flex items-center justify-between text-xs"><span className="flex items-center gap-2 text-fg-dim"><Spinner />{phase === "finalizing" ? "Validando o arquivo…" : "Enviando…"}</span><span className="num text-fg-mute">{pct.toFixed(0)}%{progress.speed > 0 && phase === "uploading" ? ` · ${fmtBytes(progress.speed)}/s${eta > 1 ? ` · ${fmtDur(eta)} restantes` : ""}` : ""}</span></div>
            <Bar value={phase === "finalizing" ? 100 : pct} />
            <button className="btn btn-ghost btn-sm mt-3" onClick={cancel}><X className="h-4 w-4" />Cancelar envio</button>
          </div>
        )}
      </div>

      {!quick && (
        <div className="card card-pad flex flex-col gap-5">
          <div>
            <label className="label" htmlFor="pname">Nome do projeto</label>
            <input id="pname" className="input" value={name} maxLength={120} disabled={busy} onChange={(e) => setName(e.target.value)} />
          </div>
          <fieldset disabled={busy}>
            <legend className="label">Plataformas de destino</legend>
            <div className="grid grid-cols-2 gap-2">
              {PLATFORMS.map((p) => {
                const on = platforms.includes(p.id);
                return (
                  <button key={p.id} type="button" aria-pressed={on} onClick={() => setPlatforms((c) => (on ? (c.length > 1 ? c.filter((x) => x !== p.id) : c) : [...c, p.id]))}
                    className={cn("relative flex min-h-[56px] items-center gap-2.5 rounded-xl border px-3 text-left text-sm transition", on ? "border-white/30 bg-white/[0.07]" : "border-white/10 bg-white/[0.02] text-fg-dim hover:bg-white/[0.04]")}>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color, boxShadow: on ? `0 0 12px ${p.color}` : "none" }} />
                    <span className="font-medium">{p.label}</span>
                    {on && <Check className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-ok" />}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-fg-mute">A primeira escolhida define a pontuação principal; cada plataforma recebe textos próprios.</p>
          </fieldset>
          <div>
            <label className="label" htmlFor="instr">Direção criativa (opcional)</label>
            <textarea id="instr" className="input min-h-[84px] py-3" maxLength={500} disabled={busy} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Ex.: tom descontraído, público iniciante, destacar o preço…" />
          </div>
          {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
          <button className="btn btn-primary mt-auto w-full" disabled={busy || !name.trim()} onClick={() => startUpload(picked, { name: name.trim(), platforms, instructions })}>
            {busy ? <Spinner /> : <Sparkles className="h-4 w-4" />}Analisar e otimizar
          </button>
        </div>
      )}
      {quick && error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error} <button className="ml-auto underline" onClick={reset}>Tentar outro</button></p>}
    </div>
  );
}
