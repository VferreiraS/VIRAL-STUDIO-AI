import fs from "node:fs";
import { z } from "zod";
import { authed, readJson, HttpError, json } from "@/server/http";
import { createProject, fileOf, getRow, updateProject } from "@/server/projects";
import { enqueue } from "@/server/queue";
import { isSafeId, paths, ensureDir } from "@/server/storage";
import { db } from "@/server/db";
import { PLATFORM_IDS } from "@/server/platforms";

const Body = z.object({
  name: z.string().trim().max(120).optional(),
  platforms: z.array(z.enum(PLATFORM_IDS as [string, ...string[]])).min(1).max(4).optional(),
  instructions: z.string().trim().max(500).optional(),
});

/** "Criar nova versão": novo projeto a partir do mesmo vídeo original, com outras opções. */
export const POST = authed<{ id: string }>(async (req, { user, params }) => {
  const b = Body.parse(await readJson(req));
  const row = isSafeId(params.id) ? getRow(user.id, params.id) : undefined;
  if (!row) throw new HttpError(404, "Projeto não encontrado");
  const src = fileOf(user.id, row.id, `original.${row.ext}`);
  if (row.files_expired || !fs.existsSync(src)) throw new HttpError(410, "O vídeo original não está mais disponível.");
  const rootId: string = row.parent_id ?? row.id;
  const maxV = (db().prepare("SELECT MAX(version) v FROM projects WHERE user_id=? AND (id=? OR parent_id=?)").get(user.id, rootId, rootId) as { v: number }).v;
  const name = b.name || String(row.name).replace(/\s+v\d+$/i, "") + ` v${maxV + 1}`;
  const pid = createProject({
    userId: user.id, name, originalName: row.original_name, ext: row.ext, size: row.size, sha256: row.sha256,
    platforms: b.platforms ?? JSON.parse(row.platforms), options: { instructions: b.instructions ?? JSON.parse(row.options || "{}").instructions },
    parentId: rootId, version: maxV + 1,
  });
  const dst = fileOf(user.id, pid, `original.${row.ext}`);
  ensureDir(paths.project(user.id, pid));
  try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
  updateProject(pid, { files: { original: row.ext } });
  enqueue(pid);
  return json({ projectId: pid }, { status: 201 });
});
