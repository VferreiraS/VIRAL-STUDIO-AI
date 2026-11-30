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
  allowRegistration: (process.env.ALLOW_REGISTRATION ?? "true") !== "false",
  defaultRetentionDays: Number(process.env.DEFAULT_RETENTION_DAYS ?? 30),
  ffmpeg: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH || "ffprobe",
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY || "",
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    baseURL: process.env.VS_ANTHROPIC_BASE_URL || undefined,
  },
  transcribe: {
    apiKey: process.env.TRANSCRIBE_API_KEY || process.env.OPENAI_API_KEY || "",
    baseURL: (process.env.TRANSCRIBE_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
    model: process.env.TRANSCRIBE_MODEL || "whisper-1",
  },
  allowedExtensions: ["mp4", "m4v", "mov", "webm", "mkv", "avi", "mpg", "mpeg", "ts", "3gp", "flv", "wmv"],
};

export const aiConfigured = () => !!config.anthropic.apiKey;
export const transcriptionConfigured = () => !!config.transcribe.apiKey;
