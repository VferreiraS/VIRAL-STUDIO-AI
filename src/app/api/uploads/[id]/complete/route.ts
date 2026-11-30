import fs from "node:fs";
import { z } from "zod";
import { authed, readJson, HttpError, json } from "@/server/http";
import { db } from "@/server/db";
import { ensureDir, isSafeId, paths, sha256File } from "@/server/storage";
import { validateVideo, ValidationError } from "@/server/media/validate";
import { createProject, updateProject } from "@/server/projects";
import { enqueue } from "@/server/queue";
import { PLATFORM_IDS } from "@/server/platforms";
import { cleanName } from "@/server/ai/local";

const Body = z.object({
  name: z.string().trim().max(120).optional(),
  platforms: z.array(z.enum(PLATFORM_IDS as [string, ...string[]])).min(1, "Escolha ao menos uma plataforma").max(4),
  instructions: z.string().trim().max(500).optional(),
});

export const POST = authed<{ id: string }>(async (req, { user, params }) => {
  const b = Body.parse(await readJson(req));
  const up = isSafeId(params.id) ? (db().prepare("SELECT * FROM uploads WHERE id=? AND user_id=?").get(params.id, user.id) as { id: string; filename: string; ext: string; size: number; status: string } | undefined) : undefined;
  if (!up || up.status !== "uploading") throw new HttpError(404, "Upload não encontrado");
  const part = paths.upload(user.id, up.id);
  const size = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (size !== up.size) throw new HttpError(409, `Upload incompleto (${size}/${up.size} bytes).`, "incomplete");
  try {
    const { info } = await validateVideo(part, up.ext);
    const sha = await sha256File(part);
    const name = b.name || cleanName(up.filename);
    const pid = createProject({ userId: user.id, name, originalName: up.filename, ext: up.ext, size, sha256: sha, platforms: b.platforms, options: { instructions: b.instructions } });
    ensureDir(paths.project(user.id, pid));
    fs.renameSync(part, `${paths.project(user.id, pid)}/original.${up.ext}`);
    db().prepare("DELETE FROM uploads WHERE id=?").run(up.id);
    updateProject(pid, { media: info, files: { original: up.ext } });
    enqueue(pid);
    return json({ projectId: pid }, { status: 201 });
  } catch (e) {
    if (e instanceof ValidationError) {
      fs.rmSync(part, { force: true });
      db().prepare("DELETE FROM uploads WHERE id=?").run(up.id);
      throw new HttpError(422, e.message, "invalid_file");
    }
    throw e;
  }
});
