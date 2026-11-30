import fs from "node:fs";
import path from "node:path";
import base from "../config/platforms.json";
import { config } from "./config";
import type { MediaInfo } from "./media/probe";

export type PlatformRule = {
  id: string; label: string; short: string; color: string; aspect: string; minShortSide: number;
  idealDuration: [number, number]; maxDuration: number; maxSizeMB: number; titleMax: number; captionMax: number;
  hashtags: { min: number; max: number }; tagsSupported: boolean; tagsMaxChars?: number; hookSeconds: number;
  style: string; tips: string[];
};
export type PlatformId = "instagram_reels" | "tiktok" | "youtube_shorts" | "facebook_reels";
export const PLATFORM_IDS = Object.keys(base.platforms) as PlatformId[];

/** Lido a cada chamada: editar o JSON (ou DATA_DIR/platform-rules.json) atualiza as regras sem rebuild. */
export function getPlatformRules(): { lastReviewed: string; note: string; platforms: Record<string, PlatformRule>; overridden: boolean } {
  const result = JSON.parse(JSON.stringify(base)) as { lastReviewed: string; note: string; platforms: Record<string, PlatformRule> };
  let overridden = false;
  try {
    const f = path.join(config.dataDir, "platform-rules.json");
    if (fs.existsSync(f)) {
      const o = JSON.parse(fs.readFileSync(f, "utf8"));
      if (o.lastReviewed) result.lastReviewed = String(o.lastReviewed);
      for (const [id, v] of Object.entries(o.platforms ?? {})) if (result.platforms[id]) Object.assign(result.platforms[id], v);
      overridden = true;
    }
  } catch {
    /* override inválido é ignorado; o baseline continua valendo */
  }
  return { ...result, overridden };
}

export const getPlatform = (id: string) => getPlatformRules().platforms[id];

export type FitCheck = { id: string; label: string; status: "ok" | "warn" | "fail"; detail: string; points: number };

/** Compatibilidade técnica MEDIDA do arquivo com as regras da plataforma (0–100). */
export function platformFit(info: MediaInfo, rule: PlatformRule): { score: number; checks: FitCheck[] } {
  const checks: FitCheck[] = [];
  const ratio = info.width / info.height;
  const [aw, ah] = rule.aspect.split(":").map(Number);
  const target = aw / ah;
  const diff = Math.abs(ratio - target) / target;
  const shortSide = Math.min(info.width, info.height);

  if (diff < 0.03) checks.push({ id: "aspect", label: "Proporção", status: "ok", points: 100, detail: `${info.aspect} (${info.width}×${info.height}) — ideal ${rule.aspect}` });
  else if (ratio < 1 && ratio >= 0.7) checks.push({ id: "aspect", label: "Proporção", status: "warn", points: 60, detail: `${info.aspect}: vertical, mas não preenche a tela (${rule.aspect} é o ideal)` });
  else if (ratio < 1) checks.push({ id: "aspect", label: "Proporção", status: "warn", points: 50, detail: `${info.aspect}: vertical estreito; ideal ${rule.aspect}` });
  else if (ratio === 1 || Math.abs(ratio - 1) < 0.05) checks.push({ id: "aspect", label: "Proporção", status: "warn", points: 35, detail: `Quadrado (1:1): ocupa só parte da tela; ideal ${rule.aspect}` });
  else checks.push({ id: "aspect", label: "Proporção", status: "fail", points: 20, detail: `Horizontal (${info.aspect}): será exibido com barras; reenquadre para ${rule.aspect}` });

  const res = shortSide >= 1080 ? 100 : shortSide >= rule.minShortSide ? 80 : shortSide >= 480 ? 45 : 20;
  checks.push({
    id: "resolution", label: "Resolução", points: res,
    status: res >= 80 ? "ok" : res >= 45 ? "warn" : "fail",
    detail: `${shortSide}p no menor lado (${shortSide >= 1080 ? "Full HD+" : `mínimo recomendado ${rule.minShortSide}p`})`,
  });

  const d = info.duration;
  const [lo, hi] = rule.idealDuration;
  let dp: number;
  let dd: string;
  let ds: FitCheck["status"] = "ok";
  if (d > rule.maxDuration) { dp = 10; ds = "fail"; dd = `${fmt(d)} excede o máximo de ${fmt(rule.maxDuration)} para ${rule.short}`; }
  else if (d >= lo && d <= hi) { dp = 100; dd = `${fmt(d)} dentro da faixa ideal (${fmt(lo)}–${fmt(hi)})`; }
  else if (d < lo) { dp = d < 3 ? 35 : 70; ds = "warn"; dd = `${fmt(d)} é curto; faixa ideal ${fmt(lo)}–${fmt(hi)} (curto demais limita a entrega da mensagem)`; }
  else { dp = Math.max(40, 100 - ((d - hi) / (rule.maxDuration - hi)) * 55); ds = "warn"; dd = `${fmt(d)} acima da faixa ideal (${fmt(lo)}–${fmt(hi)}); considere cortar até o essencial`; }
  checks.push({ id: "duration", label: "Duração", status: ds, detail: dd, points: Math.round(dp) });

  const mb = info.size / 1e6;
  checks.push({
    id: "size", label: "Tamanho do arquivo", points: mb <= rule.maxSizeMB ? 100 : 0,
    status: mb <= rule.maxSizeMB ? "ok" : "fail", detail: `${mb.toFixed(1)} MB (limite ${rule.maxSizeMB} MB)`,
  });

  const fps = info.fps;
  checks.push({
    id: "fps", label: "Quadros por segundo", points: fps >= 24 ? 100 : 50, status: fps >= 24 ? "ok" : "warn",
    detail: `${fps.toFixed(fps % 1 ? 2 : 0)} fps${fps >= 24 ? "" : " — abaixo de 24 fps pode parecer travado"}`,
  });

  const weights: Record<string, number> = { aspect: 0.35, duration: 0.3, resolution: 0.2, size: 0.05, fps: 0.1 };
  const score = checks.reduce((a, c) => a + c.points * (weights[c.id] ?? 0), 0);
  return { score: Math.round(score), checks };
}

export function fmt(sec: number) {
  if (sec < 90) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s ? `${m}min ${s}s` : `${m}min`;
}
