import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { run } from "../media/run";
import { countPackets, probeRaw, SAFE_INPUT, toMediaInfo, type MediaInfo, type RawProbe } from "../media/probe";
import { inspectMetadata, type Finding, type MetadataReport } from "./inspect";
import { sha256File } from "../storage";

export type CleanResult = {
  outFile: string;
  method: "copy" | "transcode";
  reason?: string;
  removed: Finding[];
  preserved: Finding[];
  remaining: Finding[];
  after: MetadataReport;
  integrity: {
    ok: boolean;
    durationDelta: number;
    videoPackets: [number, number];
    audioPackets: [number, number];
    sameCodecs: boolean;
    sameDimensions: boolean;
    originalSha256: string;
    originalUntouched: boolean;
  };
  ffmpegArgs: string;
};

const MP4_FAMILY = new Set(["mp4", "m4v", "mov", "3gp"]);
const MP4_VIDEO_OK = new Set(["h264", "hevc", "av1", "mpeg4"]);
const MP4_AUDIO_OK = new Set(["aac", "mp3", "ac3", "eac3", "opus", "alac"]);
const WEBM_VIDEO_OK = new Set(["vp8", "vp9", "av1"]);
const WEBM_AUDIO_OK = new Set(["opus", "vorbis"]);

export function planContainer(ext: string, info: MediaInfo): { ext: string; copy: boolean; reason?: string } {
  const a = info.acodec;
  if (MP4_FAMILY.has(ext)) {
    const ok = MP4_VIDEO_OK.has(info.vcodec) && (!a || MP4_AUDIO_OK.has(a));
    return ok ? { ext: "mp4", copy: true } : { ext: "mp4", copy: false, reason: `codec ${info.vcodec}/${a ?? "sem áudio"} não cabe em MP4 sem recodificação` };
  }
  if (ext === "webm") {
    const ok = WEBM_VIDEO_OK.has(info.vcodec) && (!a || WEBM_AUDIO_OK.has(a));
    return ok ? { ext: "webm", copy: true } : { ext: "webm", copy: false, reason: "codecs incompatíveis com WebM" };
  }
  if (ext === "mkv") return { ext: "mkv", copy: true };
  const ok = MP4_VIDEO_OK.has(info.vcodec) && (!a || MP4_AUDIO_OK.has(a));
  return ok ? { ext: "mp4", copy: true } : { ext: "mp4", copy: false, reason: `formato .${ext} exige conversão para MP4` };
}

/**
 * Gera uma NOVA versão sem metadados privados. O original nunca é aberto para escrita.
 * - mantém só fluxos de vídeo/áudio reais (descarta faixas de telemetria/GPS, capas e capítulos)
 * - preserva avisos de copyright/licença (nunca removemos créditos ou procedência)
 * - preserva a rotação (display matrix) e usa remux sem perdas sempre que possível
 */
export async function cleanVideo(opts: {
  input: string;
  ext: string;
  outDir: string;
  raw: RawProbe;
  info: MediaInfo;
  before: MetadataReport;
  originalSha256: string;
  signal?: AbortSignal;
}): Promise<CleanResult> {
  const { input, outDir, raw, info, before, signal } = opts;
  const plan = planContainer(opts.ext, info);
  const outFile = path.join(outDir, `clean.${plan.ext}`);

  const keep: number[] = [];
  raw.streams.forEach((s, i) => {
    if (s.disposition?.attached_pic) return;
    if (s.codec_type === "video" && keep.every((k) => raw.streams[k].codec_type !== "video")) keep.push(i); // 1º vídeo
    if (s.codec_type === "audio") keep.push(i);
  });
  const mapArgs = keep.flatMap((i) => ["-map", `0:${i}`]);

  const rights = before.findings.filter((f) => f.level === "rights" && f.source === "container");
  const rightsArgs: string[] = [];
  for (const r of rights) if (/^[A-Za-z_]+$/.test(r.key)) rightsArgs.push("-metadata", `${r.key}=${r.value}`);

  const codecArgs = plan.copy
    ? ["-c", "copy", ...(info.vcodec === "hevc" && plan.ext === "mp4" ? ["-tag:v", "hvc1"] : [])]
    : plan.ext === "webm"
      ? ["-c:v", "libvpx-vp9", "-crf", "28", "-b:v", "0", "-c:a", "libopus"]
      : ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k"];

  const args = [
    "-hide_banner", "-v", "error", "-nostdin", ...SAFE_INPUT, "-i", input,
    ...mapArgs,
    "-map_metadata", "-1", "-map_metadata:s:v", "-1", "-map_metadata:s:a", "-1", "-map_chapters", "-1", "-dn", "-sn",
    ...codecArgs,
    ...rightsArgs,
    "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
    ...(plan.ext === "mp4" ? ["-movflags", "+faststart"] : []),
    "-y", outFile,
  ];
  const r = await run(config.ffmpeg, args, { signal, timeoutMs: 2 * 3600_000 });
  if (r.code !== 0 || !fs.existsSync(outFile)) throw new Error("Falha ao gerar o vídeo sem metadados: " + r.stderr.slice(-300));

  // ── verificação pós-processamento ──
  const afterRaw = await probeRaw(outFile, signal);
  const afterInfo = toMediaInfo(afterRaw);
  const after = await inspectMetadata(outFile, afterRaw, signal);
  const [pb, pa] = await Promise.all([countPackets(input, signal), countPackets(outFile, signal)]);

  const sig = (f: Finding) => `${f.category}|${f.key.toLowerCase()}|${f.value}`;
  const afterSet = new Set(after.findings.map(sig));
  const priv = before.findings.filter((f) => f.level === "private");
  const removed = priv.filter((f) => !afterSet.has(sig(f)));
  const remaining = after.findings.filter((f) => f.level === "private");
  const preserved = after.findings.filter((f) => f.level === "rights");

  const durationDelta = Math.abs(afterInfo.duration - info.duration);
  const sameCodecs = plan.copy ? afterInfo.vcodec === info.vcodec && afterInfo.acodec === info.acodec : true;
  const sameDimensions = afterInfo.width === info.width && afterInfo.height === info.height;
  const packetsOk = plan.copy ? pb.video === pa.video && pb.audio === pa.audio : pa.video > 0;
  const sha = await sha256File(input);

  return {
    outFile,
    method: plan.copy ? "copy" : "transcode",
    reason: plan.reason,
    removed,
    preserved,
    remaining,
    after,
    integrity: {
      ok: durationDelta < 0.25 && sameCodecs && sameDimensions && packetsOk,
      durationDelta,
      videoPackets: [pb.video, pa.video],
      audioPackets: [pb.audio, pa.audio],
      sameCodecs,
      sameDimensions,
      originalSha256: opts.originalSha256,
      originalUntouched: sha === opts.originalSha256,
    },
    ffmpegArgs: `ffmpeg ${args.filter((a) => a !== input && a !== outFile).join(" ")}`,
  };
}
