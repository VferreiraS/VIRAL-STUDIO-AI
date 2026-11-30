import { authed, json } from "@/server/http";
import { aiConfigured, config, transcriptionConfigured } from "@/server/config";
import { getPlatformRules } from "@/server/platforms";
import { run } from "@/server/media/run";

export const GET = authed(async () => {
  const v = await run(config.ffmpeg, ["-version"], { timeoutMs: 5000 }).catch(() => null);
  const rules = getPlatformRules();
  return json({
    ffmpeg: v?.code === 0 ? v.stdout.split("\n")[0] : null,
    ai: { configured: aiConfigured(), model: aiConfigured() ? config.anthropic.model : null },
    transcription: { configured: transcriptionConfigured(), model: transcriptionConfigured() ? config.transcribe.model : null, host: new URL(config.transcribe.baseURL).host },
    limits: { maxUploadBytes: config.maxUploadBytes, maxDurationSec: config.maxDurationSec, chunkBytes: config.chunkBytes, extensions: config.allowedExtensions },
    platforms: Object.values(rules.platforms).map((p) => ({ id: p.id, label: p.label, short: p.short, color: p.color, aspect: p.aspect, idealDuration: p.idealDuration, maxDuration: p.maxDuration })),
    rulesReviewed: rules.lastReviewed,
  });
});
