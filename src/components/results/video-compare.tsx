"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Columns2, Download, Share2, ShieldCheck, Video } from "lucide-react";
import { useToast } from "../toast";
import { haptic } from "@/lib/haptics";
import { Spinner } from "../ui/primitives";
import type { ProjectDTO } from "@/lib/types";
import { cn, fmtBytes } from "@/lib/format";

export type PlayerHandle = { seek: (t: number) => void };

export const VideoCompare = forwardRef<PlayerHandle, { p: ProjectDTO }>(function VideoCompare({ p }, ref) {
  const { toast } = useToast();
  const [sharing, setSharing] = useState(false);
  const [mode, setMode] = useState<"original" | "clean" | "both">(p.files.clean ? "clean" : "original");
  const refs = useRef<Record<string, HTMLVideoElement | null>>({});
  useImperativeHandle(ref, () => ({
    seek: (t) => { const v = mode === "both" ? refs.current.clean ?? refs.current.original : refs.current[mode]; if (v) { v.currentTime = t; void v.play().catch(() => {}); } },
  }));
  const tabs = [["original", "Original", Video, p.files.original], ["clean", "Sem metadados privados", ShieldCheck, p.files.clean], ["both", "Lado a lado", Columns2, p.files.original && p.files.clean]] as const;
  const poster = p.files.thumb ? `/api/projects/${p.id}/media/thumb` : undefined;
  const Player = ({ kind }: { kind: "original" | "clean" }) => (
    <div className="relative overflow-hidden rounded-xl bg-black">
      <video ref={(el) => { refs.current[kind] = el; }} src={`/api/projects/${p.id}/media/${kind}`} poster={poster} controls playsInline preload="metadata" className="mx-auto max-h-[62dvh] w-full" />
      <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium backdrop-blur">{kind === "original" ? "Original" : "Sem metadados"}</span>
    </div>
  );
  /** iOS: a folha de compartilhamento permite "Salvar Vídeo" direto nas Fotos. Exige baixar o arquivo para a memória — limitado por tamanho. */
  async function share() {
    const MAX = 250 * 1024 * 1024;
    const size = p.cleanReport?.outputSize ?? 0;
    if (size > MAX) return toast("Arquivo grande demais para salvar por aqui. Use “Baixar vídeo otimizado” e salve em Arquivos.", "info");
    setSharing(true);
    try {
      const res = await fetch(`/api/projects/${p.id}/media/clean`);
      if (!res.ok) throw new Error("Falha ao obter o vídeo");
      const blob = await res.blob();
      const file = new File([blob], `${p.name.replace(/[^\w .-]/g, "") || "video"}.${p.cleanReport?.outputFormat.toLowerCase() ?? "mp4"}`, { type: blob.type || "video/mp4" });
      if (!navigator.canShare?.({ files: [file] })) { toast("Seu navegador não permite compartilhar arquivos. Use o botão Baixar.", "info"); }
      else { await navigator.share({ files: [file], title: p.name }); haptic("success"); }
    } catch (e) { if ((e as Error).name !== "AbortError") toast((e as Error).message || "Não foi possível compartilhar", "err"); }
    setSharing(false);
  }
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function" && typeof navigator.canShare === "function"), []);
  const unavailable = !p.files.original && !p.files.clean;
  return (
    <div className="card overflow-hidden">
      <div className="flex gap-1 overflow-x-auto border-b border-white/[0.06] p-2 [scrollbar-width:none]" role="tablist">
        {tabs.map(([id, label, Icon, on]) => (
          <button key={id} role="tab" aria-selected={mode === id} disabled={!on} onClick={() => setMode(id)} className={cn("flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] transition disabled:opacity-35", id === "both" && "max-sm:hidden", mode === id ? "bg-white/[0.09] text-fg" : "text-fg-dim hover:bg-white/[0.05]")}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>
      <div className="p-3 sm:p-4">
        {unavailable ? (
          <div className="grid aspect-video place-items-center text-center text-sm text-fg-mute">Os arquivos de vídeo deste projeto expiraram ou foram removidos (política de retenção).<br />A análise em texto continua disponível.</div>
        ) : mode === "both" ? (
          <div className="grid gap-3 sm:grid-cols-2"><Player kind="original" /><Player kind="clean" /></div>
        ) : (
          <Player kind={mode} />
        )}
        <p className="mt-2.5 text-[11px] leading-snug text-fg-mute">Se o vídeo não tocar no navegador (alguns codecs de MOV/MKV), baixe o arquivo — a análise não depende da reprodução.</p>
      </div>
      <div className="grid gap-2 border-t border-white/[0.06] p-3 sm:grid-cols-2 sm:p-4">
        <a className={cn("btn btn-primary", !p.files.clean && "pointer-events-none opacity-45")} href={`/api/projects/${p.id}/media/clean?download=1`} download>
          <Download className="h-4 w-4" />Baixar vídeo otimizado{p.cleanReport ? <span className="num ml-1 text-xs font-normal opacity-70">{fmtBytes(p.cleanReport.outputSize)}</span> : null}
        </a>
        {canShare && p.files.clean && <button className="btn btn-ghost sm:col-span-2" onClick={share} disabled={sharing}>{sharing ? <Spinner /> : <Share2 className="h-4 w-4" />}Salvar nas Fotos / Compartilhar</button>}
        <a className={cn("btn btn-ghost", !p.files.original && "pointer-events-none opacity-45")} href={`/api/projects/${p.id}/media/original?download=1`} download><Download className="h-4 w-4" />Baixar original</a>
      </div>
    </div>
  );
});
