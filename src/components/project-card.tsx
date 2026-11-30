import Link from "next/link";
import { Film } from "lucide-react";
import type { ProjectSummary } from "@/lib/types";
import { ago, fmtDur } from "@/lib/format";
import { PlatformDot, StatusBadge } from "./ui/primitives";
import { MiniScore } from "./score";

export function Thumb({ p, className = "" }: { p: Pick<ProjectSummary, "id" | "files">; className?: string }) {
  return (
    <div className={`relative overflow-hidden bg-ink-800 ${className}`}>
      {p.files.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/projects/${p.id}/media/thumb`} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <div className="grid h-full w-full place-items-center text-fg-mute"><Film className="h-6 w-6" /></div>
      )}
    </div>
  );
}

export function ProjectRow({ p }: { p: ProjectSummary }) {
  return (
    <Link href={`/projects/${p.id}`} className="group flex items-center gap-3.5 rounded-xl px-2 py-2.5 transition hover:bg-white/[0.04]">
      <Thumb p={p} className="h-[68px] w-[52px] shrink-0 rounded-lg border border-white/10" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="truncate text-[15px] font-medium">{p.name}</span>{p.version > 1 && <span className="chip !px-1.5 !py-0">v{p.version}</span>}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge status={p.status} />
          {p.platforms.slice(0, 2).map((id) => <PlatformDot key={id} id={id} />)}
          <span className="num text-xs text-fg-mute">{p.duration ? fmtDur(p.duration) : ""} · {ago(p.createdAt)}</span>
        </div>
        {(p.status === "processing" || p.status === "queued") && <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-ember to-amber2 transition-all" style={{ width: `${Math.max(4, p.progress)}%` }} /></div>}
      </div>
      {p.score !== null && <MiniScore value={p.score} />}
    </Link>
  );
}
