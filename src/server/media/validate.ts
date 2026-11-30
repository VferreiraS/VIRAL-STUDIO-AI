import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { probeMedia, type MediaInfo, type RawProbe } from "./probe";

export class ValidationError extends Error {}

export function extOf(name: string) {
  return path.extname(name).replace(".", "").toLowerCase();
}

export function checkNameAndSize(name: string, size: number) {
  const ext = extOf(name);
  if (!ext || !config.allowedExtensions.includes(ext)) {
    throw new ValidationError(
      `Formato ".${ext || "?"}" não suportado. Use: ${config.allowedExtensions.map((e) => e.toUpperCase()).join(", ")}.`,
    );
  }
  if (!Number.isFinite(size) || size <= 0) throw new ValidationError("O arquivo está vazio.");
  if (size > config.maxUploadBytes) {
    throw new ValidationError(`Arquivo grande demais (${(size / 1e6).toFixed(0)} MB). O limite é ${(config.maxUploadBytes / 1e6).toFixed(0)} MB.`);
  }
  return ext;
}

type Sig = "isobmff" | "ebml" | "riff" | "asf" | "flv" | "mpeg" | "unknown";

function sniff(buf: Buffer): Sig {
  if (buf.length >= 12 && buf.toString("latin1", 4, 8) === "ftyp") return "isobmff";
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return "ebml";
  if (buf.length >= 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12).startsWith("AVI")) return "riff";
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x3026b275) return "asf";
  if (buf.toString("latin1", 0, 3) === "FLV") return "flv";
  if (buf.length >= 4 && (buf.readUInt32BE(0) === 0x000001ba || buf.readUInt32BE(0) === 0x000001b3)) return "mpeg";
  if (buf[0] === 0x47 && buf.length > 188 && buf[188] === 0x47) return "mpeg"; // MPEG-TS
  if (buf.length > 4 && buf.toString("latin1", 0, 4) === "\u0000\u0000\u0000\u0000") return "unknown";
  return "unknown";
}

const EXT_SIG: Record<string, Sig[]> = {
  mp4: ["isobmff"], m4v: ["isobmff"], mov: ["isobmff"], "3gp": ["isobmff"],
  webm: ["ebml"], mkv: ["ebml"], avi: ["riff"], wmv: ["asf"], flv: ["flv"],
  mpg: ["mpeg"], mpeg: ["mpeg"], ts: ["mpeg"],
};

/** Verifica a assinatura binária real do arquivo (não confia na extensão nem no Content-Type). */
export function checkMagic(file: string, ext: string) {
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(400);
  const n = fs.readSync(fd, buf, 0, buf.length, 0);
  fs.closeSync(fd);
  const sig = sniff(buf.subarray(0, n));
  const allowed = EXT_SIG[ext] ?? [];
  if (!allowed.includes(sig)) {
    throw new ValidationError("O conteúdo do arquivo não corresponde a um vídeo válido do formato informado.");
  }
}

export async function validateVideo(file: string, ext: string, signal?: AbortSignal): Promise<{ raw: RawProbe; info: MediaInfo }> {
  checkMagic(file, ext);
  let probed;
  try {
    probed = await probeMedia(file, signal);
  } catch (e) {
    throw new ValidationError(e instanceof Error ? e.message : "Vídeo ilegível");
  }
  const { info } = probed;
  if (!(info.duration > 0.5)) throw new ValidationError("Não foi possível determinar a duração do vídeo (ou ele tem menos de 0,5 s).");
  if (!(info.width > 0 && info.height > 0)) throw new ValidationError("Dimensões de vídeo inválidas.");
  if (info.duration > config.maxDurationSec) {
    throw new ValidationError(`Vídeo longo demais (${Math.round(info.duration / 60)} min). O limite é ${Math.round(config.maxDurationSec / 60)} min.`);
  }
  return probed;
}
