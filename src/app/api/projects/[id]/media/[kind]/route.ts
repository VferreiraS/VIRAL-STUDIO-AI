import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { authed, HttpError } from "@/server/http";
import { fileOf, getRow } from "@/server/projects";
import { isSafeId } from "@/server/storage";

const MIME: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo", jpg: "image/jpeg" };

/** Nome de arquivo seguro e ASCII (acentos viram letras base) — compatível com todos os navegadores. */
function safeName(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ._()-]/g, "_").replace(/_{2,}/g, "_").trim().slice(0, 100) || "video";
}

/** Serve mídia privada (somente do dono) com suporte a Range para seek no player e iOS Safari. */
export const GET = authed<{ id: string; kind: string }>(async (req: NextRequest, { user, params }) => {
  if (!isSafeId(params.id)) throw new HttpError(404, "Não encontrado");
  const row = getRow(user.id, params.id);
  if (!row) throw new HttpError(404, "Não encontrado");
  const files = JSON.parse(row.files || "{}") as Record<string, string>;
  const u = new URL(req.url);
  let file: string, ext: string, dlName: string;
  if (params.kind === "original") {
    if (!files.original || row.files_expired) throw new HttpError(410, "Arquivo expirado ou removido");
    ext = files.original; file = fileOf(user.id, row.id, `original.${ext}`); dlName = `${safeName(row.name)}-original.${ext}`;
  } else if (params.kind === "clean") {
    if (!files.clean || row.files_expired) throw new HttpError(410, "Arquivo expirado ou removido");
    ext = files.clean; file = fileOf(user.id, row.id, `clean.${ext}`); dlName = `${safeName(row.name)}-sem-metadados.${ext}`;
  } else if (params.kind === "thumb") {
    ext = "jpg"; file = fileOf(user.id, row.id, "thumb.jpg"); dlName = "thumb.jpg";
  } else if (params.kind === "frame") {
    const i = Number(u.searchParams.get("i"));
    if (!Number.isInteger(i) || i < 0 || i > 40 || row.files_expired) throw new HttpError(404, "Não encontrado");
    ext = "jpg"; file = fileOf(user.id, row.id, path.join("frames", `frame_${String(i).padStart(2, "0")}.jpg`)); dlName = "frame.jpg";
  } else throw new HttpError(404, "Não encontrado");

  if (!fs.existsSync(file)) throw new HttpError(404, "Arquivo não encontrado");
  const size = fs.statSync(file).size;
  const headers: Record<string, string> = {
    "Content-Type": MIME[ext] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
  };
  if (params.kind === "thumb" || params.kind === "frame") headers["Cache-Control"] = "private, max-age=86400";
  if (u.searchParams.get("download")) headers["Content-Disposition"] = `attachment; filename="${dlName}"`;

  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0, end = size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1; }
    else { start = Math.max(0, size - Number(range[2])); }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as unknown as ReadableStream;
  return new Response(stream, { status, headers });
});
