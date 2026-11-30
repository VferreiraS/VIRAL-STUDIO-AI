import type { Content, PlatformContent, ProjectDTO } from "./types";
import { platformMeta } from "./platforms-meta";

export const hashtagLine = (c: PlatformContent) => [...c.hashtags.niche, ...c.hashtags.broad].join(" ");

export function platformPackage(c: PlatformContent, platformId: string): string {
  const label = platformMeta(platformId)?.label ?? platformId;
  const L: string[] = [`══ ${label} ══`];
  if (c.titles.length) L.push("", "TÍTULOS", ...c.titles.map((t, i) => `${i + 1}. ${t.text}`));
  if (c.captions.length) L.push("", "LEGENDAS", ...c.captions.map((x) => `[${x.style}] ${x.text}`));
  const h = hashtagLine(c);
  if (h) L.push("", "HASHTAGS", h);
  if (c.tags.length) L.push("", "TAGS", c.tags.join(", "));
  const cta = [...c.cta.comments, ...c.cta.share, ...c.cta.interaction];
  if (cta.length) L.push("", "CTA", ...cta.map((x) => `• ${x}`));
  return L.join("\n");
}

export function fullReport(p: ProjectDTO, content: Content | null): string {
  const L: string[] = [`VIRAL STUDIO AI — ${p.name}`];
  if (p.scoring) L.push(`Viral Potential Score: ${p.scoring.total}/100 (${p.scoring.band}) — estimativa, não previsão.`);
  if (p.analysis?.summary) L.push("", "RESUMO", p.analysis.summary);
  if (p.scoring) L.push("", "CRITÉRIOS", ...p.scoring.criteria.map((c) => `• ${c.label}: ${c.score}/100`));
  if (content) for (const id of p.platforms) if (content.byPlatform[id]) L.push("", platformPackage(content.byPlatform[id], id));
  return L.join("\n");
}
