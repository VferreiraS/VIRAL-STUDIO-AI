import { activeLlm, config } from "./config";
import { run } from "./media/run";
import { exifToolVersion } from "./metadata/exiftool";
import { ocrAvailable } from "./ai/ocr";
import { transcriptionStatus, type TranscriptionStatus } from "./ai/transcribe";
import { getPlatformRules } from "./platforms";

export type IntegrationsStatus = {
  ffmpeg: string | null;
  exiftool: string | null;
  ocr: { ok: boolean; detail: string };
  transcription: TranscriptionStatus;
  llm: { configured: boolean; provider: "anthropic" | "openai" | null; model: string | null; host: string | null; vision: boolean };
  rulesReviewed: string;
  maxUploadMb: number;
  maxDurationMin: number;
};

/** Estado de tudo que o servidor usa (nunca expõe chaves). */
export async function integrationsStatus(): Promise<IntegrationsStatus> {
  const [v, exif, transcription] = await Promise.all([run(config.ffmpeg, ["-version"], { timeoutMs: 5000 }).catch(() => null), exifToolVersion(), transcriptionStatus()]);
  const llm = activeLlm();
  return {
    ffmpeg: v?.code === 0 ? v.stdout.split("\n")[0] : null,
    exiftool: exif,
    ocr: ocrAvailable(),
    transcription,
    llm: { configured: !!llm, provider: llm?.provider ?? null, model: llm?.model ?? null, host: llm?.host ?? null, vision: llm?.vision ?? false },
    rulesReviewed: getPlatformRules().lastReviewed,
    maxUploadMb: Math.round(config.maxUploadBytes / 1048576),
    maxDurationMin: Math.round(config.maxDurationSec / 60),
  };
}
