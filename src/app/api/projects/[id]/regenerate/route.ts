import { z } from "zod";
import { authed, readJson, HttpError, json } from "@/server/http";
import { getProject, updateProject } from "@/server/projects";
import { generateContent, mergeContent, resolveLanguage } from "@/server/ai/engine";
import { ALL_CATS, type CatKey } from "@/server/ai/schemas";
import { PLATFORM_IDS, getPlatformRules, platformFit } from "@/server/platforms";
import { isSafeId } from "@/server/storage";
import { db } from "@/server/db";
import { DEFAULT_SETTINGS } from "@/server/auth";

const Body = z.object({
  categories: z.array(z.enum(ALL_CATS as [CatKey, ...CatKey[]])).min(1).optional(),
  platform: z.enum(PLATFORM_IDS as [string, ...string[]]).optional(),
  instructions: z.string().trim().max(500).optional(),
});

/** Regenera UMA categoria (títulos, legendas…) para uma plataforma — ou adiciona uma nova plataforma ao projeto. */
export const POST = authed<{ id: string }>(async (req, { user, params }) => {
  const b = Body.parse(await readJson(req));
  const p = isSafeId(params.id) ? getProject(user.id, params.id) : null;
  if (!p) throw new HttpError(404, "Projeto não encontrado");
  if (!p.analysis || !p.media) throw new HttpError(409, "A análise ainda não foi concluída.");
  if (p.status === "processing" || p.status === "queued") throw new HttpError(409, "Aguarde o processamento terminar.");

  const rules = getPlatformRules().platforms;
  const targetIds = b.platform ? [b.platform] : p.platforms;
  const adding = !!b.platform && !p.platforms.includes(b.platform);
  const cats = adding ? undefined : b.categories;
  const prev: Record<string, any> = {};
  if (!adding) for (const id of targetIds) prev[id] = Object.fromEntries((cats ?? ALL_CATS).map((c) => [c, (p.content?.byPlatform[id] as any)?.[c]]));

  const row = db().prepare("SELECT settings FROM users WHERE id=?").get(user.id) as { settings: string };
  const settings = { ...DEFAULT_SETTINGS, ...JSON.parse(row.settings) };
  const language = resolveLanguage(settings.contentLanguage, p.transcript);
  const r = await generateContent({
    name: p.name, analysis: p.analysis, transcript: p.transcript, info: p.media, platforms: targetIds.map((id) => rules[id]), language,
    categories: cats, instructions: b.instructions ?? p.options.instructions, previous: adding ? undefined : prev, seed: Date.now() % 100000,
  });
  const content = mergeContent(p.content, r.byPlatform, r.engine, language);
  const patch: Record<string, unknown> = { content };
  if (adding) {
    patch.platforms = [...p.platforms, b.platform];
    if (p.scoring) patch.scoring = { ...p.scoring, platformFit: { ...p.scoring.platformFit, [b.platform!]: platformFit(p.media, rules[b.platform!]) } };
  }
  updateProject(p.id, patch);
  return json({ content, warning: r.warning ?? null, platforms: (patch.platforms as string[]) ?? p.platforms, scoring: (patch.scoring as unknown) ?? p.scoring });
});
