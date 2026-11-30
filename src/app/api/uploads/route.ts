import fs from "node:fs";
import { z } from "zod";
import { authed, readJson, HttpError, json } from "@/server/http";
import { config } from "@/server/config";
import { db, now } from "@/server/db";
import { checkNameAndSize, ValidationError } from "@/server/media/validate";
import { ensureDir, newId, paths } from "@/server/storage";

const Body = z.object({ filename: z.string().min(1).max(260), size: z.number().int().positive() });

export const POST = authed(async (req, { user }) => {
  const b = Body.parse(await readJson(req));
  let ext: string;
  try {
    ext = checkNameAndSize(b.filename, b.size);
  } catch (e) {
    if (e instanceof ValidationError) throw new HttpError(422, e.message, "invalid_file");
    throw e;
  }
  const used = (db().prepare("SELECT COALESCE(SUM(size),0) s FROM projects WHERE user_id=? AND files_expired=0").get(user.id) as { s: number }).s;
  const pending = (db().prepare("SELECT COALESCE(SUM(size),0) s FROM uploads WHERE user_id=? AND status='uploading'").get(user.id) as { s: number }).s;
  if (used + pending + b.size > config.userQuotaBytes) {
    throw new HttpError(413, `Cota de armazenamento excedida (${Math.round(config.userQuotaBytes / 1e9)} GB). Exclua projetos antigos para liberar espaço.`, "quota");
  }
  const id = newId();
  ensureDir(paths.uploads(user.id));
  fs.writeFileSync(paths.upload(user.id, id), "", { mode: 0o600 });
  db().prepare("INSERT INTO uploads (id,user_id,filename,ext,size,received,status,created_at) VALUES (?,?,?,?,?,0,'uploading',?)").run(id, user.id, b.filename.slice(0, 200), ext, b.size, now());
  return json({ id, chunkSize: config.chunkBytes }, { status: 201 });
});
