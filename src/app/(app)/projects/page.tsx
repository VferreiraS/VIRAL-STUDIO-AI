import Link from "next/link";
import { Plus } from "lucide-react";
import { getUser } from "@/server/auth";
import { listProjects } from "@/server/projects";
import { Library } from "@/components/library";
import { LiveRefresh } from "@/components/live-refresh";

export const dynamic = "force-dynamic";
export const metadata = { title: "Projetos" };

export default async function ProjectsPage() {
  const user = (await getUser())!;
  const projects = listProjects(user.id);
  return (
    <div className="space-y-6 animate-rise">
      <LiveRefresh active={projects.some((p) => p.status === "processing" || p.status === "queued")} />
      <header className="flex items-end justify-between gap-4">
        <div><p className="eyebrow">Biblioteca</p><h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Projetos</h1></div>
        <Link href="/new" className="btn btn-primary"><Plus className="h-4 w-4" /><span className="hidden sm:inline">Novo projeto</span><span className="sm:hidden">Novo</span></Link>
      </header>
      <Library initial={projects} />
    </div>
  );
}
