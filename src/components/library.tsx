"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Film, MoreVertical, Pencil, Search, Trash2, X } from "lucide-react";
import type { ProjectSummary } from "@/lib/types";
import { api, cn, fmtBytes, fmtDate, fmtDur } from "@/lib/format";
import { Dialog, Empty, PlatformDot, Spinner, StatusBadge } from "./ui/primitives";
import { MiniScore } from "./score";
import { Thumb } from "./project-card";
import { useToast } from "./toast";

const FILTERS = [["all", "Todos"], ["done", "Concluídos"], ["processing", "Em andamento"], ["failed", "Com erro"]] as const;

export function Library({ initial }: { initial: ProjectSummary[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [items, setItems] = useState(initial);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const [del, setDel] = useState<ProjectSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const shown = useMemo(() => items.filter((p) => {
    if (q && !p.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === "all") return true;
    if (filter === "processing") return p.status === "processing" || p.status === "queued";
    if (filter === "failed") return p.status === "failed" || p.status === "cancelled";
    return p.status === filter;
  }), [items, q, filter]);

  async function rename(id: string) {
    const name = draft.trim();
    setEditing(null);
    if (!name) return;
    try {
      await api(`/api/projects/${id}`, { method: "PATCH", json: { name } });
      setItems((c) => c.map((p) => (p.id === id ? { ...p, name } : p)));
      toast("Projeto renomeado");
    } catch (e) { toast((e as Error).message, "err"); }
  }
  async function remove() {
    if (!del) return;
    setBusy(true);
    try {
      await api(`/api/projects/${del.id}`, { method: "DELETE" });
      setItems((c) => c.filter((p) => p.id !== del.id));
      toast("Projeto e arquivos excluídos definitivamente");
      setDel(null);
      router.refresh();
    } catch (e) { toast((e as Error).message, "err"); }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-mute" />
          <input className="input !pl-10" placeholder="Buscar projetos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar projetos" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist">
          {FILTERS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={cn("min-h-[40px] shrink-0 rounded-full border px-3.5 text-sm transition", filter === id ? "border-white/25 bg-white/[0.09] text-fg" : "border-white/10 text-fg-dim hover:bg-white/[0.04]")}>{label}</button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="card"><Empty icon={<Film className="h-6 w-6" />} title={items.length ? "Nada encontrado" : "Sua biblioteca está vazia"}>{items.length ? "Ajuste a busca ou o filtro." : <>Projetos aparecem aqui assim que você enviar o primeiro vídeo. <Link href="/new" className="text-ember underline">Novo projeto</Link></>}</Empty></div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => (
            <li key={p.id} className="card group relative overflow-hidden transition hover:border-white/20">
              <Link href={`/projects/${p.id}`} className="block" aria-label={`Abrir ${p.name}`}>
                <Thumb p={p} className="aspect-[16/10] w-full" />
                <div className="absolute left-3 top-3"><StatusBadge status={p.status} /></div>
                {(p.status === "processing" || p.status === "queued") && <div className="absolute inset-x-0 top-[calc(62.5%-3px)] h-[3px] bg-black/50"><div className="h-full bg-gradient-to-r from-ember to-amber2" style={{ width: `${Math.max(4, p.progress)}%` }} /></div>}
              </Link>
              <div className="flex items-start gap-3 p-4">
                <div className="min-w-0 flex-1">
                  {editing === p.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); void rename(p.id); }} className="flex items-center gap-1">
                      <input autoFocus className="input !min-h-[38px] !py-1" value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} aria-label="Novo nome" />
                      <button className="btn btn-quiet btn-icon !min-h-[38px] !min-w-[38px] text-ok" aria-label="Salvar"><Check className="h-4 w-4" /></button>
                      <button type="button" className="btn btn-quiet btn-icon !min-h-[38px] !min-w-[38px]" aria-label="Cancelar" onClick={() => setEditing(null)}><X className="h-4 w-4" /></button>
                    </form>
                  ) : (
                    <Link href={`/projects/${p.id}`} className="flex items-center gap-2"><span className="truncate font-medium">{p.name}</span>{p.version > 1 && <span className="chip !px-1.5 !py-0">v{p.version}</span>}</Link>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {p.platforms.map((id) => <PlatformDot key={id} id={id} />)}
                  </div>
                  <div className="num mt-1.5 text-xs text-fg-mute">{fmtDate(p.createdAt)}{p.duration ? ` · ${fmtDur(p.duration)}` : ""} · {fmtBytes(p.size)}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    {p.files.clean && <span className="chip !py-0.5 text-ok">sem metadados</span>}
                    {p.files.original && <span className="chip !py-0.5">original</span>}
                    {p.filesExpired && <span className="chip !py-0.5 text-warn">arquivos expirados</span>}
                  </div>
                </div>
                {p.score !== null && <MiniScore value={p.score} />}
                <div className="relative">
                  <button className="btn btn-quiet btn-icon -mr-2" aria-label="Mais ações" aria-expanded={menu === p.id} onClick={() => setMenu(menu === p.id ? null : p.id)}><MoreVertical className="h-4 w-4" /></button>
                  {menu === p.id && (
                    <>
                      <button aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(null)} />
                      <div className="absolute right-0 top-11 z-20 w-44 overflow-hidden rounded-xl border border-white/10 bg-ink-800 py-1 shadow-2xl">
                        <button className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 text-sm hover:bg-white/[0.06]" onClick={() => { setMenu(null); setDraft(p.name); setEditing(p.id); }}><Pencil className="h-4 w-4" />Renomear</button>
                        <button className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 text-sm text-bad hover:bg-bad/10" onClick={() => { setMenu(null); setDel(p); }}><Trash2 className="h-4 w-4" />Excluir</button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!del} onClose={() => !busy && setDel(null)} title="Excluir projeto?" footer={<><button className="btn btn-ghost" disabled={busy} onClick={() => setDel(null)}>Cancelar</button><button className="btn btn-danger" disabled={busy} onClick={remove}>{busy && <Spinner />}Excluir definitivamente</button></>}>
        <p><b className="text-fg">{del?.name}</b> será apagado com o vídeo original, a versão limpa, as miniaturas e todas as análises. Os arquivos são sobrescritos antes da remoção. Esta ação não pode ser desfeita.</p>
      </Dialog>
    </div>
  );
}
