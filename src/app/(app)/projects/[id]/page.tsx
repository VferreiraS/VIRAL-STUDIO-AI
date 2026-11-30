import { notFound } from "next/navigation";
import { getUser } from "@/server/auth";
import { getProject } from "@/server/projects";
import { getPlatformRules } from "@/server/platforms";
import { isSafeId } from "@/server/storage";
import { ProjectView } from "@/components/project-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Projeto" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getUser())!;
  const project = isSafeId(id) ? getProject(user.id, id) : null;
  if (!project) notFound();
  const r = getPlatformRules();
  const rules = { lastReviewed: r.lastReviewed, platforms: Object.fromEntries(Object.entries(r.platforms).map(([k, v]) => [k, { style: v.style, tips: v.tips, aspect: v.aspect, idealDuration: v.idealDuration, maxDuration: v.maxDuration, hashtags: v.hashtags, captionMax: v.captionMax, titleMax: v.titleMax }])) };
  return <ProjectView initial={project} rules={rules} />;
}
