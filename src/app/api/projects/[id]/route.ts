import { z } from "zod";
import { authed, readJson, HttpError, json } from "@/server/http";
import { deleteProject, getProject, getRow, updateProject } from "@/server/projects";
import { cancelProject } from "@/server/queue";
import { isSafeId } from "@/server/storage";

const guard = (id: string) => { if (!isSafeId(id)) throw new HttpError(404, "Projeto não encontrado"); };

export const GET = authed<{ id: string }>(async (_req, { user, params }) => {
  guard(params.id);
  const p = getProject(user.id, params.id);
  if (!p) throw new HttpError(404, "Projeto não encontrado");
  return json({ project: p });
});

export const PATCH = authed<{ id: string }>(async (req, { user, params }) => {
  guard(params.id);
  if (!getRow(user.id, params.id)) throw new HttpError(404, "Projeto não encontrado");
  const { name } = z.object({ name: z.string().trim().min(1, "Nome obrigatório").max(120) }).parse(await readJson(req));
  updateProject(params.id, { name });
  return json({ ok: true, name });
});

export const DELETE = authed<{ id: string }>(async (_req, { user, params }) => {
  guard(params.id);
  const row = getRow(user.id, params.id);
  if (!row) throw new HttpError(404, "Projeto não encontrado");
  if (row.status === "processing" || row.status === "queued") {
    cancelProject(params.id);
    await new Promise((r) => setTimeout(r, 400)); // dá tempo do ffmpeg encerrar antes de apagar arquivos
  }
  deleteProject(user.id, params.id);
  return json({ ok: true });
});
