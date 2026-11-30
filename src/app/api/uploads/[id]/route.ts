import fs from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { authed, HttpError, json } from "@/server/http";
import { config } from "@/server/config";
import { db } from "@/server/db";
import { paths, isSafeId } from "@/server/storage";

type Up = { id: string; size: number; received: number; status: string };
function load(userId: string, id: string): Up {
  const r = isSafeId(id) ? (db().prepare("SELECT * FROM uploads WHERE id=? AND user_id=?").get(id, userId) as Up | undefined) : undefined;
  if (!r) throw new HttpError(404, "Upload não encontrado");
  return r;
}

/** Estado do upload — permite retomar do byte certo após queda de conexão. */
export const GET = authed<{ id: string }>(async (_req, { user, params }) => {
  const up = load(user.id, params.id);
  const file = paths.upload(user.id, up.id);
  return json({ received: fs.existsSync(file) ? fs.statSync(file).size : 0, size: up.size, status: up.status });
});

/** Recebe um pedaço (chunk) em streaming, sem carregar o arquivo inteiro na memória. */
export const PUT = authed<{ id: string }>(async (req, { user, params }) => {
  const up = load(user.id, params.id);
  if (up.status !== "uploading") throw new HttpError(409, "Upload já finalizado");
  const file = paths.upload(user.id, up.id);
  const current = fs.existsSync(file) ? fs.statSync(file).size : 0;
  const offset = Number(req.headers.get("x-upload-offset"));
  if (!Number.isInteger(offset) || offset !== current) {
    return json({ error: "Deslocamento inesperado", received: current }, { status: 409 });
  }
  if (!req.body) throw new HttpError(400, "Corpo vazio");
  const maxChunk = config.chunkBytes * 2;
  let bytes = 0;
  const limiter = new Transform({
    transform(chunk, _enc, cb) {
      bytes += chunk.length;
      if (bytes > maxChunk || current + bytes > up.size) return cb(new Error("limite excedido"));
      cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as never), limiter, fs.createWriteStream(file, { flags: "a", mode: 0o600 }));
  } catch {
    fs.truncateSync(file, current); // descarta chunk parcial para manter a consistência
    throw new HttpError(400, "Chunk inválido ou interrompido", "chunk");
  }
  const received = fs.statSync(file).size;
  db().prepare("UPDATE uploads SET received=? WHERE id=?").run(received, up.id);
  return json({ received, size: up.size });
});

export const DELETE = authed<{ id: string }>(async (_req, { user, params }) => {
  const up = load(user.id, params.id);
  fs.rmSync(paths.upload(user.id, up.id), { force: true });
  db().prepare("DELETE FROM uploads WHERE id=?").run(up.id);
  return json({ ok: true });
});
