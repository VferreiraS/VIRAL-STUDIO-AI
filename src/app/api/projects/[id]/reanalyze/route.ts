import fs from "node:fs";
import { authed, HttpError, json } from "@/server/http";
import { fileOf, getRow } from "@/server/projects";
import { enqueue } from "@/server/queue";
import { isSafeId } from "@/server/storage";

export const POST = authed<{ id: string }>(async (_req, { user, params }) => {
  const row = isSafeId(params.id) ? getRow(user.id, params.id) : undefined;
  if (!row) throw new HttpError(404, "Projeto não encontrado");
  if (row.status === "processing" || row.status === "queued") throw new HttpError(409, "O projeto já está em processamento.");
  if (row.files_expired || !fs.existsSync(fileOf(user.id, row.id, `original.${row.ext}`))) {
    throw new HttpError(410, "O vídeo original não está mais disponível (prazo de retenção). Envie-o novamente em um novo projeto.");
  }
  enqueue(row.id);
  return json({ ok: true });
});
