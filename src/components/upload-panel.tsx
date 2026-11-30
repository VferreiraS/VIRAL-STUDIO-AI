"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CloudDownload, FileVideo, Film, FolderOpen, Images, RotateCw, Sparkles, WifiOff, X } from "lucide-react";
import { api, cn, fmtBytes, fmtDur } from "@/lib/format";
import { EXTENSIONS, PLATFORMS } from "@/lib/platforms-meta";
import { haptic } from "@/lib/haptics";
import { Bar, Spinner } from "./ui/primitives";

type Limits = { maxUploadBytes: number; maxDurationSec: number; chunkBytes: number };
type Picked = { file: File; url: string; duration?: number; width?: number; height?: number; previewFailed?: boolean };
type Phase = "idle" | "uploading" | "waiting" | "finalizing" | "error";
type Pending = { id: string; filename: string; size: number; received: number };
type Opts = { name: string; platforms: string[]; instructions: string };

const DEFAULT_LIMITS: Limits = { maxUploadBytes: 2048 * 1024 * 1024, maxDurationSec: 3600, chunkBytes: 8 * 1024 * 1024 };
const MOBILE_CHUNK = 4 * 1024 * 1024; // blocos menores = menos memória e retomada mais fina em rede móvel
const extOf = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
class Aborted extends Error {}

/** Espera a internet voltar (evento `online`) ou o Safari voltar ao primeiro plano — o que vier primeiro, com teto de tempo. */
function waitForReturn(signal: AbortSignal, ms: number) {
  return new Promise<void>((resolve, reject) => {
    const done = () => { clean(); resolve(); };
    const onVis = () => { if (!document.hidden) done(); };
    const t = setTimeout(done, ms);
    const onAbort = () => { clean(); reject(new Aborted()); };
    const clean = () => { clearTimeout(t); window.removeEventListener("online", done); document.removeEventListener("visibilitychange", onVis); signal.removeEventListener("abort", onAbort); };
    window.addEventListener("online", done);
    document.addEventListener("visibilitychange", onVis);
    signal.addEventListener("abort", onAbort);
  });
}

export function UploadPanel({ defaultPlatform, quick = false }: { defaultPlatform: string; quick?: boolean }) {
  const router = useRouter();
  const galleryRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploadIdRef = useRef<string | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const resumeRef = useRef<Pending | null>(null);
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState({ sent: 0, speed: 0 });
  const [name, setName] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([defaultPlatform]);
  const [instructions, setInstructions] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [fine, setFine] = useState(false);

  useEffect(() => {
    setFine(window.matchMedia("(pointer: fine)").matches);
    api<{ limits: Limits }>("/api/system").then((s) => setLimits(s.limits)).catch(() => {});
    api<{ pending: Pending[] }>("/api/uploads").then((r) => setPending(r.pending)).catch(() => {});
  }, []);
  const pickedUrl = picked?.url;
  useEffect(() => () => { if (pickedUrl) URL.revokeObjectURL(pickedUrl); }, [pickedUrl]);
  useEffect(() => () => { void wakeRef.current?.release().catch(() => {}); }, []);

  const validate = useCallback((f: File): string | null => {
    const ext = extOf(f.name);
    if (!EXTENSIONS.includes(ext)) return `Formato ".${ext || "?"}" não suportado. Use MP4, MOV, M4V, WEBM, MKV e similares.`;
    if (f.type && !f.type.startsWith("video/") && f.type !== "application/octet-stream") return "Este arquivo não parece ser um vídeo.";
    if (f.size === 0) return "O arquivo está vazio. Se está no iCloud, aguarde terminar de baixar e tente de novo.";
    if (f.size > limits.maxUploadBytes) return `Arquivo grande demais (${fmtBytes(f.size)}). O limite é ${fmtBytes(limits.maxUploadBytes)}.`;
    return null;
  }, [limits]);

  const startUpload = useCallback(async (p: Picked, opts: Opts, resume?: Pending | null) => {
    setPhase("uploading");
    setError("");
    setProgress({ sent: 0, speed: 0 });
    const ac = new AbortController();
    abortRef.current = ac;
    try { // mantém a tela acesa durante o envio (Safari iOS 16.4+); se falhar, segue normalmente
      const wl = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen");
      if (wl) wakeRef.current = wl;
    } catch { /* sem wake lock */ }
    const reacquire = async () => { // o Safari libera o wake lock ao ir para segundo plano
      if (document.hidden || !abortRef.current || abortRef.current.signal.aborted) return;
      try { const wl = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen"); if (wl) wakeRef.current = wl; } catch { /* */ }
    };
    document.addEventListener("visibilitychange", reacquire);
    try {
      let id: string, chunk: number, offset = 0;
      if (resume) {
        id = resume.id; chunk = MOBILE_CHUNK;
        const st = await api<{ received: number }>(`/api/uploads/${id}`, { signal: ac.signal });
        offset = st.received;
      } else {
        const init = await api<{ id: string; chunkSize: number }>("/api/uploads", { method: "POST", json: { filename: p.file.name, size: p.file.size }, signal: ac.signal });
        id = init.id; chunk = Math.min(init.chunkSize, MOBILE_CHUNK);
      }
      uploadIdRef.current = id;
      const startOffset = offset;
      const t0 = Date.now();
      let fails = 0;
      while (offset < p.file.size) {
        const end = Math.min(offset + chunk, p.file.size);
        try {
          const res = await fetch(`/api/uploads/${id}`, { method: "PUT", body: p.file.slice(offset, end), headers: { "x-upload-offset": String(offset), "Content-Type": "application/octet-stream" }, signal: ac.signal, credentials: "same-origin" });
          if (res.status === 409) { // servidor tem outra posição (ex.: chunk gravado mas resposta perdida): alinha e segue
            const j = await res.json().catch(() => ({}));
            if (typeof j.received === "number") { offset = j.received; continue; }
          }
          if (res.status === 401) throw Object.assign(new Error("Sessão expirada. Entre novamente e retome o envio."), { fatal: true });
          if (!res.ok) {
            const msg = (await res.json().catch(() => ({}))).error || `Falha no envio (${res.status})`;
            if (res.status < 500 && res.status !== 408 && res.status !== 429) throw Object.assign(new Error(msg), { fatal: true });
            throw new Error(msg);
          }
          offset = end; fails = 0;
          setPhase("uploading");
          const el = (Date.now() - t0) / 1000;
          setProgress({ sent: offset, speed: el > 0 ? (offset - startOffset) / el : 0 });
        } catch (e) {
          if (ac.signal.aborted) throw new Aborted();
          if ((e as { fatal?: boolean }).fatal) throw e;
          // rede caiu / Safari suspenso: não desiste — espera voltar e confere onde o servidor parou
          fails++;
          setPhase("waiting");
          await waitForReturn(ac.signal, Math.min(2000 * fails, 15000));
          try { offset = (await api<{ received: number }>(`/api/uploads/${id}`, { signal: ac.signal })).received; } catch { /* ainda sem rede */ }
        }
      }
      setPhase("finalizing");
      const done = await api<{ projectId: string }>(`/api/uploads/${id}/complete`, { method: "POST", json: { name: opts.name || undefined, platforms: opts.platforms, instructions: opts.instructions || undefined }, signal: ac.signal });
      haptic("success");
      router.push(`/projects/${done.projectId}`);
    } catch (e) {
      if (e instanceof Aborted || ac.signal.aborted) { setPhase("idle"); return; }
      haptic("error");
      setError((e as Error).message);
      setPhase("error");
      if ((e as { status?: number }).status === 422 && uploadIdRef.current) fetch(`/api/uploads/${uploadIdRef.current}`, { method: "DELETE" }).catch(() => {});
    } finally {
      document.removeEventListener("visibilitychange", reacquire);
      void wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
    }
  }, [router]);

  const onFile = useCallback((f: File | undefined | null) => {
    if (!f) return;
    const v = validate(f);
    if (v) { haptic("error"); setError(v); setPhase("error"); setPicked(null); return; }
    haptic("light");
    setError(""); setPhase("idle");
    const url = URL.createObjectURL(f);
    const next: Picked = { file: f, url };
    setPicked(next);
    setName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    const match = resumeRef.current && resumeRef.current.size === f.size ? resumeRef.current : null; // mesmo arquivo → retoma
    resumeRef.current = null;
    if (match) setPending((c) => c.filter((x) => x.id !== match.id));
    const probe = document.createElement("video");
    probe.preload = "metadata"; probe.muted = true; probe.playsInline = true;
    probe.onloadedmetadata = () => {
      const d = probe.duration;
      if (Number.isFinite(d) && d > limits.maxDurationSec) { setError(`Vídeo longo demais (${Math.round(d / 60)} min). O limite é ${Math.round(limits.maxDurationSec / 60)} min.`); setPhase("error"); setPicked(null); return; }
      setPicked((c) => (c && c.url === url ? { ...c, duration: d, width: probe.videoWidth, height: probe.videoHeight } : c));
    };
    probe.onerror = () => setPicked((c) => (c && c.url === url ? { ...c, previewFailed: true } : c));
    probe.src = url;
    if (quick || match) void startUpload(next, { name: "", platforms: [defaultPlatform], instructions: "" }, match);
  }, [validate, limits.maxDurationSec, quick, startUpload, defaultPlatform]);

  function cancel() {
    abortRef.current?.abort();
    if (uploadIdRef.current) fetch(`/api/uploads/${uploadIdRef.current}`, { method: "DELETE" }).catch(() => {});
    setPhase("idle");
    if (quick) setPicked(null);
  }
  function pause() { // mantém o upload parcial no servidor para retomar depois
    abortRef.current?.abort();
    setPhase("idle"); setPicked(null);
    api<{ pending: Pending[] }>("/api/uploads").then((r) => setPending(r.pending)).catch(() => {});
  }
  const reset = () => { setPicked(null); setError(""); setPhase("idle"); for (const r of [galleryRef, filesRef]) if (r.current) r.current.value = ""; };
  const busy = phase === "uploading" || phase === "finalizing" || phase === "waiting";
  const pct = picked ? (progress.sent / picked.file.size) * 100 : 0;
  const eta = progress.speed > 0 && picked ? (picked.file.size - progress.sent) / progress.speed : 0;

  const inputs = (
    <>
      {/* Galeria: video/* abre a biblioteca de Fotos (e também "Escolher Arquivo") no Safari iOS */}
      <input ref={galleryRef} type="file" accept="video/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {/* Arquivos: extensões explícitas abrem o app Arquivos (iCloud Drive, Dropbox, "Neste iPhone"…) */}
      <input ref={filesRef} type="file" accept=".mp4,.mov,.m4v,.webm,.mkv,.avi,.mpg,.mpeg,.ts,.3gp,.flv,.wmv" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => onFile(e.target.files?.[0])} />
    </>
  );

  // ── sem arquivo ──
  if (!picked) {
    return (
      <div className="space-y-3">
        {inputs}
        {pending.length > 0 && (
          <div className="card card-pad !p-3.5 border-amber2/30" role="status">
            <div className="flex items-center gap-2 text-sm font-medium"><RotateCw className="h-4 w-4 text-amber2" />Envio interrompido</div>
            {pending.slice(0, 2).map((pd) => (
              <div key={pd.id} className="mt-2.5 rounded-xl bg-white/[0.04] p-3">
                <div className="truncate text-sm">{pd.filename}</div>
                <div className="num mt-1 flex justify-between text-xs text-fg-mute"><span>{fmtBytes(pd.received)} de {fmtBytes(pd.size)}</span><span>{Math.round((pd.received / pd.size) * 100)}%</span></div>
                <Bar value={(pd.received / pd.size) * 100} tone="warn" className="mt-1.5" />
                <div className="mt-3 flex gap-2">
                  <button className="btn btn-primary btn-sm flex-1" onClick={() => { resumeRef.current = pd; haptic("light"); galleryRef.current?.click(); }}>Retomar — escolher o mesmo vídeo</button>
                  <button className="btn btn-ghost btn-sm" aria-label="Descartar envio" onClick={() => { fetch(`/api/uploads/${pd.id}`, { method: "DELETE" }).catch(() => {}); setPending((c) => c.filter((x) => x.id !== pd.id)); }}><X className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
            <p className="mt-2 text-[11px] text-fg-mute">Escolha o mesmo vídeo e o envio continua de onde parou.</p>
          </div>
        )}
        <div
          onDragOver={fine ? (e) => { e.preventDefault(); setDrag(true); } : undefined}
          onDragLeave={fine ? () => setDrag(false) : undefined}
          onDrop={fine ? (e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); } : undefined}
          className={cn("rounded-xl2 border border-dashed p-4 text-center transition sm:p-6", drag ? "border-ember bg-ember/10" : "border-white/15 bg-white/[0.02]")}
        >
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-ink-800"><Film className="h-6 w-6 text-ember" /></div>
          <p className="text-[17px] font-semibold">{drag ? "Solte o vídeo aqui" : "Escolha um vídeo"}</p>
          <p className="mx-auto mt-1 max-w-xs text-[13px] leading-relaxed text-fg-mute">Até {fmtBytes(limits.maxUploadBytes)} e {Math.round(limits.maxDurationSec / 60)} min. Vídeos grandes são enviados em partes e retomam sozinhos se a conexão cair.</p>
          <div className={cn("mt-4 grid gap-2.5", !quick && "sm:grid-cols-2")}>
            <button type="button" className="btn btn-primary !min-h-[54px] !text-[16px]" onClick={() => { haptic("light"); galleryRef.current?.click(); }}><Images className="h-5 w-5" />Galeria de Fotos</button>
            <button type="button" className="btn btn-ghost !min-h-[54px] !text-[16px]" onClick={() => { haptic("light"); filesRef.current?.click(); }}><FolderOpen className="h-5 w-5" />Arquivos · iCloud Drive</button>
          </div>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-fg-mute"><CloudDownload className="h-3.5 w-3.5" />Vídeos no iCloud são baixados pelo iOS antes do envio.</p>
        </div>
        {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      </div>
    );
  }

  // ── com arquivo ──
  return (
    <div className={cn("grid gap-4", !quick && "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]")}>
      {inputs}
      <div className="card overflow-hidden">
        <div className="relative grid place-items-center bg-black">
          {picked.previewFailed ? (
            <div className="grid aspect-video w-full place-items-center gap-2 p-6 text-center text-sm text-fg-mute"><Film className="h-8 w-8" />Pré-visualização indisponível (codec/formato).<br />O arquivo ainda pode ser analisado normalmente.</div>
          ) : (
            <video src={picked.url} controls playsInline preload="metadata" className="max-h-[46dvh] w-full" />
          )}
        </div>
        <div className="flex items-center gap-3 p-4">
          <FileVideo className="h-5 w-5 shrink-0 text-fg-mute" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-medium">{picked.file.name}</div>
            <div className="num mt-0.5 flex flex-wrap gap-x-3 text-xs text-fg-mute">
              <span>{fmtBytes(picked.file.size)}</span><span>{picked.duration ? fmtDur(picked.duration) : "…"}</span>
              {picked.width ? <span>{picked.width}×{picked.height}</span> : null}<span className="uppercase">{extOf(picked.file.name)}</span>
            </div>
          </div>
          {!busy && <button className="btn btn-quiet btn-icon" aria-label="Remover arquivo" onClick={reset}><X className="h-5 w-5" /></button>}
        </div>
        {busy && (
          <div className="border-t border-white/[0.06] p-4" aria-live="polite">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className={cn("flex items-center gap-2", phase === "waiting" ? "text-warn" : "text-fg-dim")}>
                {phase === "waiting" ? <><WifiOff className="h-4 w-4" />Sem conexão — retomando sozinho…</> : <><Spinner />{phase === "finalizing" ? "Validando o arquivo…" : "Enviando…"}</>}
              </span>
              <span className="num text-fg-mute">{pct.toFixed(0)}%{progress.speed > 0 && phase === "uploading" ? ` · ${fmtBytes(progress.speed)}/s${eta > 1 ? ` · ${fmtDur(eta)}` : ""}` : ""}</span>
            </div>
            <Bar value={phase === "finalizing" ? 100 : pct} tone={phase === "waiting" ? "warn" : "ember"} />
            <p className="num mt-1.5 text-[11px] text-fg-mute">{fmtBytes(progress.sent)} de {fmtBytes(picked.file.size)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="btn btn-ghost" onClick={pause} disabled={phase === "finalizing"}>Pausar e sair</button>
              <button className="btn btn-danger" onClick={cancel}><X className="h-4 w-4" />Cancelar</button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-fg-mute">Mantenha esta tela aberta durante o envio. Se o iPhone bloquear ou você trocar de app, o envio continua de onde parou ao voltar.</p>
          </div>
        )}
      </div>

      {!quick && (
        <div className="card card-pad flex flex-col gap-5">
          <div><label className="label" htmlFor="pname">Nome do projeto</label><input id="pname" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
          <fieldset>
            <legend className="label">Plataformas de destino</legend>
            <div className="grid grid-cols-2 gap-2">
              {PLATFORMS.map((p) => {
                const on = platforms.includes(p.id);
                return (
                  <button key={p.id} type="button" aria-pressed={on} onClick={() => { haptic("light"); setPlatforms((c) => (on ? (c.length > 1 ? c.filter((x) => x !== p.id) : c) : [...c, p.id])); }}
                    className={cn("relative flex min-h-[56px] items-center gap-2.5 rounded-xl border px-3 text-left text-[15px] transition active:scale-[.98]", on ? "border-white/30 bg-white/[0.07]" : "border-white/10 bg-white/[0.02] text-fg-dim")}>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color, boxShadow: on ? `0 0 12px ${p.color}` : "none" }} />
                    <span className="font-medium">{p.label}</span>
                    {on && <Check className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-ok" />}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-fg-mute">A primeira escolhida define a pontuação principal; cada plataforma recebe textos próprios.</p>
          </fieldset>
          <div><label className="label" htmlFor="instr">Direção criativa (opcional)</label><textarea id="instr" className="input min-h-[84px] py-3" maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Ex.: tom descontraído, público iniciante…" /></div>
          {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
          {!busy && <button className="btn btn-primary !min-h-[54px] !text-[16px] mt-auto w-full" disabled={!name.trim()} onClick={() => { haptic("light"); void startUpload(picked, { name: name.trim(), platforms, instructions }); }}><Sparkles className="h-5 w-5" />Analisar e otimizar</button>}
        </div>
      )}
      {quick && error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3.5 py-3 text-sm text-bad"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error} <button className="ml-auto underline" onClick={reset}>Tentar outro</button></p>}
    </div>
  );
}
