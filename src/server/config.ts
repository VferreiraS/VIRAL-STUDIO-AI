import path from "node:path";

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

export const config = {
  dataDir: path.resolve(process.env.DATA_DIR || "./data"),
  maxUploadBytes: num(process.env.MAX_UPLOAD_MB, 2048) * 1024 * 1024,
  maxDurationSec: num(process.env.MAX_DURATION_SEC, 3600),
  userQuotaBytes: num(process.env.USER_QUOTA_MB, 10240) * 1024 * 1024,
  chunkBytes: 8 * 1024 * 1024,
  workerConcurrency: Math.min(4, num(process.env.WORKER_CONCURRENCY, 1)),
  /** open = qualquer um se cadastra · first = só o 1º usuário (recomendado ao publicar) · closed = ninguém */
  registration: ((v) => (v === "false" || v === "closed" ? "closed" : v === "first" ? "first" : "open"))(process.env.ALLOW_REGISTRATION ?? "true") as "open" | "first" | "closed",
  defaultRetentionDays: Number(process.env.DEFAULT_RETENTION_DAYS ?? 30),
  ffmpeg: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH || "ffprobe",
  llm: {
    /** auto = Anthropic se ANTHROPIC_API_KEY, senão servidor compatível com OpenAI se configurado */
    provider: (process.env.LLM_PROVIDER || "auto") as "auto" | "anthropic" | "openai",
    openai: {
      baseURL: (process.env.OPENAI_COMPAT_BASE_URL || "").replace(/\/$/, ""),
      apiKey: process.env.OPENAI_COMPAT_API_KEY || "",
      model: process.env.OPENAI_COMPAT_MODEL || "",
      vision: (process.env.OPENAI_COMPAT_VISION ?? "true") !== "false",
      maxImages: num(process.env.OPENAI_COMPAT_MAX_IMAGES, 8),
      timeoutMs: num(process.env.OPENAI_COMPAT_TIMEOUT_SEC, 300) * 1000,
    },
  },
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY || "",
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    baseURL: process.env.VS_ANTHROPIC_BASE_URL || undefined,
  },
  transcribe: {
    /** auto = local (faster-whisper) se instalado, senão API; local | api | off */
    provider: (process.env.TRANSCRIBE_PROVIDER || "auto") as "auto" | "local" | "api" | "off",
    local: {
      python: process.env.WHISPER_PYTHON || "",
      model: process.env.WHISPER_MODEL || "base",
      device: process.env.WHISPER_DEVICE || "cpu",
      computeType: process.env.WHISPER_COMPUTE_TYPE || "int8",
      threads: Number(process.env.WHISPER_THREADS || 0),
    },
    apiKey: process.env.TRANSCRIBE_API_KEY || process.env.OPENAI_API_KEY || "",
    baseURL: (process.env.TRANSCRIBE_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
    model: process.env.TRANSCRIBE_MODEL || "whisper-1",
  },
  allowedExtensions: ["mp4", "m4v", "mov", "webm", "mkv", "avi", "mpg", "mpeg", "ts", "3gp", "flv", "wmv"],
};

export type LlmChoice = { provider: "anthropic" | "openai"; model: string; vision: boolean; maxImages: number; host: string };
/** Provedor de IA ativo (ou null). Anthropic tem prioridade no modo auto. */
export function activeLlm(): LlmChoice | null {
  const p = config.llm.provider, o = config.llm.openai;
  const anthropicOk = !!config.anthropic.apiKey;
  const openaiOk = !!(o.baseURL && o.model);
  if ((p === "anthropic" || p === "auto") && anthropicOk) return { provider: "anthropic", model: config.anthropic.model, vision: true, maxImages: 12, host: "api.anthropic.com" };
  if ((p === "openai" || p === "auto") && openaiOk) {
    let host = o.baseURL;
    try { host = new URL(o.baseURL).host; } catch { /* mantém texto */ }
    return { provider: "openai", model: o.model, vision: o.vision, maxImages: o.maxImages, host };
  }
  return null;
}
export const aiConfigured = () => activeLlm() !== null;
export const transcriptionApiConfigured = () => !!config.transcribe.apiKey;
