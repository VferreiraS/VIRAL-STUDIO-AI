import { config } from "../config";
import { run } from "./run";

export type MediaInfo = {
  formatName: string;
  formatLabel: string;
  duration: number;
  size: number;
  bitrate: number;
  width: number; // largura exibida (já considerando rotação)
  height: number;
  codedWidth: number;
  codedHeight: number;
  rotation: number;
  fps: number;
  vcodec: string;
  vprofile?: string;
  pixFmt?: string;
  acodec?: string;
  hasAudio: boolean;
  audioChannels?: number;
  sampleRate?: number;
  videoStreams: number;
  audioStreams: number;
  otherStreams: number;
  aspect: string;
};

export type RawProbe = {
  format: { format_name?: string; format_long_name?: string; duration?: string; size?: string; bit_rate?: string; tags?: Record<string, string> };
  streams: Array<Record<string, any>>;
  chapters: Array<Record<string, any>>;
};

/** `-protocol_whitelist file` impede que playlists/arquivos maliciosos façam o ffmpeg acessar rede ou outros protocolos. */
export const SAFE_INPUT = ["-protocol_whitelist", "file"];

export async function probeRaw(file: string, signal?: AbortSignal, extra: string[] = []): Promise<RawProbe> {
  const r = await run(
    config.ffprobe,
    ["-v", "error", ...SAFE_INPUT, "-print_format", "json", "-show_format", "-show_streams", "-show_chapters", ...extra, file],
    { signal, timeoutMs: 60_000 },
  );
  if (r.code !== 0) throw new Error("Arquivo ilegível ou corrompido: " + (r.stderr.trim().split("\n").pop() || "ffprobe falhou"));
  const j = JSON.parse(r.stdout || "{}");
  return { format: j.format ?? {}, streams: j.streams ?? [], chapters: j.chapters ?? [] };
}

function parseRate(r?: string) {
  if (!r) return 0;
  const [a, b] = r.split("/").map(Number);
  return b ? a / b : a || 0;
}

export function rotationOf(s: Record<string, any>): number {
  const sd = (s.side_data_list ?? []).find((x: any) => x.rotation !== undefined);
  const raw = sd ? Number(sd.rotation) : Number(s.tags?.rotate ?? 0);
  return ((Math.round(-raw) % 360) + 360) % 360;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export function toMediaInfo(raw: RawProbe): MediaInfo {
  const v = raw.streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!v) throw new Error("O arquivo não contém uma faixa de vídeo");
  const a = raw.streams.find((s) => s.codec_type === "audio");
  const rotation = rotationOf(v);
  const cw = Number(v.width) || 0;
  const ch = Number(v.height) || 0;
  const swap = rotation === 90 || rotation === 270;
  const width = swap ? ch : cw;
  const height = swap ? cw : ch;
  const g = gcd(width, height) || 1;
  const duration = Number(raw.format.duration ?? v.duration ?? 0);
  return {
    formatName: raw.format.format_name ?? "",
    formatLabel: formatLabel(raw.format.format_name ?? "", raw.format.tags?.major_brand),
    duration,
    size: Number(raw.format.size ?? 0),
    bitrate: Number(raw.format.bit_rate ?? 0),
    width,
    height,
    codedWidth: cw,
    codedHeight: ch,
    rotation,
    fps: parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate),
    vcodec: v.codec_name ?? "?",
    vprofile: v.profile,
    pixFmt: v.pix_fmt,
    acodec: a?.codec_name,
    hasAudio: !!a,
    audioChannels: a?.channels,
    sampleRate: a?.sample_rate ? Number(a.sample_rate) : undefined,
    videoStreams: raw.streams.filter((s) => s.codec_type === "video" && !s.disposition?.attached_pic).length,
    audioStreams: raw.streams.filter((s) => s.codec_type === "audio").length,
    otherStreams: raw.streams.filter((s) => !["video", "audio"].includes(s.codec_type) || s.disposition?.attached_pic).length,
    aspect: width && height ? `${width / g}:${height / g}` : "?",
  };
}

function formatLabel(name: string, brand?: string) {
  if (name.includes("webm")) return "WEBM";
  if (name.includes("matroska")) return "MKV";
  if (name.includes("mov") || name.includes("mp4")) {
    if (brand?.startsWith("qt")) return "MOV";
    if (brand?.startsWith("3g")) return "3GP";
    return "MP4";
  }
  return name.split(",")[0].toUpperCase() || "?";
}

export async function probeMedia(file: string, signal?: AbortSignal) {
  const raw = await probeRaw(file, signal);
  return { raw, info: toMediaInfo(raw) };
}

/** Conta pacotes de cada fluxo de mídia sem decodificar (rápido) — usado para verificar integridade. */
export async function countPackets(file: string, signal?: AbortSignal): Promise<{ video: number; audio: number }> {
  const r = await run(
    config.ffprobe,
    ["-v", "error", ...SAFE_INPUT, "-count_packets", "-show_entries", "stream=codec_type,nb_read_packets,disposition", "-of", "json", file],
    { signal, timeoutMs: 10 * 60_000 },
  );
  const j = JSON.parse(r.stdout || "{}");
  const out = { video: 0, audio: 0 };
  for (const s of j.streams ?? []) {
    if (s.disposition?.attached_pic) continue;
    if (s.codec_type === "video") out.video += Number(s.nb_read_packets) || 0;
    if (s.codec_type === "audio") out.audio += Number(s.nb_read_packets) || 0;
  }
  return out;
}
