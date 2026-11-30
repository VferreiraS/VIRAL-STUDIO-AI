import { authed, json } from "@/server/http";
import { listProjects } from "@/server/projects";

export const GET = authed(async (req, { user }) => {
  const u = new URL(req.url);
  const status = u.searchParams.get("status") || undefined;
  const q = u.searchParams.get("q")?.slice(0, 80) || undefined;
  return json({ projects: listProjects(user.id, { q, status: ["queued", "processing", "done", "failed", "cancelled"].includes(status ?? "") ? status : undefined }) });
});
