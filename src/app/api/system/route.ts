import { authed, json } from "@/server/http";
import { config } from "@/server/config";
import { getPlatformRules } from "@/server/platforms";
import { integrationsStatus } from "@/server/integrations";

export const GET = authed(async () => {
  const st = await integrationsStatus();
  const rules = getPlatformRules();
  return json({
    ...st,
    limits: { maxUploadBytes: config.maxUploadBytes, maxDurationSec: config.maxDurationSec, chunkBytes: config.chunkBytes, extensions: config.allowedExtensions },
    platforms: Object.values(rules.platforms).map((p) => ({ id: p.id, label: p.label, short: p.short, color: p.color, aspect: p.aspect, idealDuration: p.idealDuration, maxDuration: p.maxDuration })),
  });
});
