import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { run } from "./run";
import { SAFE_INPUT } from "./probe";

export type SceneCut = { t: number; score: number };
export type SilenceSpan = { start: number; end: number };
export type AudioSignals = {
  integratedLufs: number | null;
  loudnessRange: number | null;
  truePeakDb: number | null;
  silence: SilenceSpan[];
  silenceRatio: number;
  /** loudness momentâneo (LUFS, máx. por segundo) — usado na linha do tempo */
  loudnessTimeline: number[];
};

const base = (signal?: AbortSignal, timeoutMs = 20 * 60_000) => ({ signal, timeoutMs });

/** Detecta cortes de cena. Reduz a 10 fps/320 px para ser rápido mesmo em vídeos longos. */
export async function detectScenes(file: string, signal?: AbortSignal, onProgress?: (t: number) => void): Promise<SceneCut[]> {
  const cuts: SceneCut[] = [];
  let pendingT: number | null = null;
  await run(
    config.ffmpeg,
    [
      "-v", "error", "-nostdin", ...SAFE_INPUT, "-i", file, "-an", "-sn", "-dn",
      "-vf", "fps=10,scale=320:-2,select='gt(scene,0.25)',metadata=print:key=lavfi.scene_score:file=-",
      "-f", "null", "-",
    ],
    {
      ...base(signal),
      onStdoutLine: (l) => {
        const t = l.match(/pts_time:([\d.]+)/);
        if (t) {
          pendingT = Number(t[1]);
          onProgress?.(pendingT);
        }
        const s = l.match(/lavfi\.scene_score=([\d.]+)/);
        if (s && pendingT !== null) {
          cuts.push({ t: pendingT, score: Number(s[1]) });
          pendingT = null;
        }
      },
    },
  );
  return cuts;
}

/** Loudness (EBU R128) + trechos de silêncio, numa única passada de áudio. */
export async function analyzeAudio(file: string, duration: number, signal?: AbortSignal, onProgress?: (t: number) => void): Promise<AudioSignals> {
  const silence: SilenceSpan[] = [];
  let openStart: number | null = null;
  const perSecond: number[] = [];
  const r = await run(
    config.ffmpeg,
    [
      "-hide_banner", "-nostdin", "-v", "info", ...SAFE_INPUT, "-i", file, "-vn", "-sn", "-dn",
      "-af", "ebur128=peak=true,silencedetect=n=-35dB:d=0.5",
      "-f", "null", "-",
    ],
    {
      ...base(signal),
      onStderrLine: (l) => {
        const ss = l.match(/silence_start: (-?[\d.]+)/);
        if (ss) openStart = Math.max(0, Number(ss[1]));
        const se = l.match(/silence_end: (-?[\d.]+)/);
        if (se && openStart !== null) {
          silence.push({ start: openStart, end: Number(se[1]) });
          openStart = null;
        }
        const m = l.match(/t:\s*([\d.]+)\s+TARGET:.*?M:\s*(-?[\d.]+|-inf|nan)/);
        if (m) {
          const t = Number(m[1]);
          const v = m[2] === "-inf" || m[2] === "nan" ? -70 : Number(m[2]);
          const sec = Math.floor(t);
          perSecond[sec] = Math.max(perSecond[sec] ?? -70, v);
          if (sec % 5 === 0) onProgress?.(t);
        }
      },
    },
  );
  if (openStart !== null) silence.push({ start: openStart, end: duration });
  const err = r.stderr;
  const sum = err.slice(err.lastIndexOf("Summary:"));
  const grab = (re: RegExp) => {
    const m = sum.match(re);
    return m ? Number(m[1]) : null;
  };
  const silentTotal = silence.reduce((a, s) => a + Math.max(0, Math.min(s.end, duration) - s.start), 0);
  const integrated = grab(/I:\s+(-?[\d.]+) LUFS/);
  for (let i = 0; i < Math.ceil(duration); i++) perSecond[i] = perSecond[i] ?? -70;
  return {
    integratedLufs: integrated !== null && integrated > -69 ? integrated : null,
    loudnessRange: grab(/LRA:\s+(-?[\d.]+) LU/),
    truePeakDb: grab(/Peak:\s+(-?[\d.]+) dBFS/),
    silence,
    silenceRatio: duration > 0 ? Math.min(1, silentTotal / duration) : 0,
    loudnessTimeline: perSecond.slice(0, Math.ceil(duration)),
  };
}

export function pickFrameTimes(duration: number, cuts: SceneCut[], max = 12): number[] {
  const safe = (t: number) => Math.min(Math.max(0, t), Math.max(0, duration - 0.1));
  const times: number[] = [safe(Math.min(0.3, duration / 4))]; // gancho: primeiros instantes
  const uniformN = Math.max(2, Math.ceil(max * 0.6));
  for (let i = 1; i <= uniformN; i++) times.push(safe((duration * i) / (uniformN + 1)));
  const strong = [...cuts].sort((a, b) => b.score - a.score);
  for (const c of strong) {
    if (times.length >= max) break;
    const t = safe(c.t + 0.35);
    if (times.every((x) => Math.abs(x - t) > 0.8)) times.push(t);
  }
  return [...new Set(times.map((t) => Math.round(t * 10) / 10))].sort((a, b) => a - b).slice(0, max);
}

export async function extractFrames(file: string, times: number[], outDir: string, signal?: AbortSignal) {
  fs.mkdirSync(outDir, { recursive: true });
  const out: { t: number; file: string; ocrFile: string }[] = [];
  for (let i = 0; i < times.length; i++) {
    const n = String(i).padStart(2, "0");
    const f = path.join(outDir, `frame_${n}.jpg`);
    const ocrFile = path.join(outDir, `ocr_${n}.jpg`);
    // uma única decodificação gera 2 saídas: 768 px (para a IA) e 1280 px (para o OCR ler texto pequeno)
    const r = await run(
      config.ffmpeg,
      [
        "-v", "error", "-nostdin", ...SAFE_INPUT, "-ss", String(times[i]), "-i", file, "-an",
        "-filter_complex", "[0:v]split=2[a][b];[a]scale='min(768,iw)':-2[s];[b]scale='min(1280,iw)':-2[l]",
        "-map", "[s]", "-frames:v", "1", "-q:v", "4", "-y", f, "-map", "[l]", "-frames:v", "1", "-q:v", "3", "-y", ocrFile,
      ],
      base(signal, 120_000),
    );
    if (r.code === 0 && fs.existsSync(f) && fs.statSync(f).size > 0) out.push({ t: times[i], file: f, ocrFile });
  }
  return out;
}

export async function makeThumbnail(file: string, at: number, outFile: string, signal?: AbortSignal) {
  const r = await run(
    config.ffmpeg,
    ["-v", "error", "-nostdin", ...SAFE_INPUT, "-ss", String(at), "-i", file, "-frames:v", "1", "-an", "-vf", "scale='min(540,iw)':-2", "-q:v", "3", "-y", outFile],
    base(signal, 120_000),
  );
  if (r.code !== 0 || !fs.existsSync(outFile)) throw new Error("Falha ao gerar miniatura");
}

/** Extrai o áudio em segmentos mono 16 kHz: MP3 32 kbps (≈14 MB/h) para APIs, ou WAV PCM para o Whisper local. */
export async function extractAudioSegments(file: string, outDir: string, segmentSec: number, signal?: AbortSignal, format: "mp3" | "wav" = "mp3") {
  fs.mkdirSync(outDir, { recursive: true });
  const pattern = path.join(outDir, `seg_%03d.${format}`);
  const codec = format === "wav" ? ["-c:a", "pcm_s16le"] : ["-c:a", "libmp3lame", "-b:a", "32k"];
  const r = await run(
    config.ffmpeg,
    ["-v", "error", "-nostdin", ...SAFE_INPUT, "-i", file, "-vn", "-sn", "-dn", "-ac", "1", "-ar", "16000", ...codec, "-f", "segment", "-segment_time", String(segmentSec), "-reset_timestamps", "1", "-y", pattern],
    base(signal),
  );
  if (r.code !== 0) throw new Error("Falha ao extrair o áudio: " + r.stderr.slice(-200));
  return fs
    .readdirSync(outDir)
    .filter((f) => f.startsWith("seg_") && f.endsWith("." + format))
    .sort()
    .map((f, i) => ({ file: path.join(outDir, f), offset: i * segmentSec }));
}
