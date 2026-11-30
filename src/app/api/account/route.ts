import fs from "node:fs";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { authed, readJson, HttpError, json } from "@/server/http";
import { db } from "@/server/db";
import { endSession } from "@/server/auth";
import { cancelProject, expireProjectFiles } from "@/server/queue";
import { paths, secureRmProject } from "@/server/storage";

/** LGPD — exclusão: apaga definitivamente a conta, projetos, análises e TODOS os arquivos. Exige a senha. */
export const DELETE = authed(async (req, { user }) => {
  const { password, scope } = z.object({ password: z.string().max(200), scope: z.enum(["media", "account"]) }).parse(await readJson(req));
  const row = db().prepare("SELECT password_hash FROM users WHERE id=?").get(user.id) as { password_hash: string };
  if (!(await bcrypt.compare(password, row.password_hash))) throw new HttpError(403, "Senha incorreta.");
  const projects = db().prepare("SELECT id FROM projects WHERE user_id=?").all(user.id) as { id: string }[];
  for (const p of projects) cancelProject(p.id);
  await new Promise((r) => setTimeout(r, 500));
  fs.rmSync(paths.uploads(user.id), { recursive: true, force: true });
  if (scope === "media") {
    for (const p of projects) expireProjectFiles(user.id, p.id); // mantém textos/analises, apaga só os vídeos
    return json({ ok: true, scope });
  }
  const root = paths.user(user.id);
  for (const p of projects) secureRmProject(paths.project(user.id, p.id));
  db().prepare("DELETE FROM users WHERE id=?").run(user.id); // cascata: sessões, uploads, projetos, jobs
  fs.rmSync(root, { recursive: true, force: true });
  await endSession();
  return json({ ok: true, scope });
});
