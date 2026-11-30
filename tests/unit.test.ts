import test from "node:test";
import assert from "node:assert/strict";
import { band, computeScoring, computeSignalStats, loudnessScore, shotLengthScore, silenceScore, WEIGHTS } from "../src/server/scoring";
import { extractKeywords, toHashtag } from "../src/server/ai/keywords";
import { classify } from "../src/server/metadata/inspect";
import { platformFit, getPlatformRules } from "../src/server/platforms";
import { sanitizeContent } from "../src/server/ai/engine";
import { checkNameAndSize, ValidationError } from "../src/server/media/validate";
import { localAnalysis } from "../src/server/ai/local";

const info: any = { width: 1080, height: 1920, aspect: "9:16", duration: 30, size: 20e6, bitrate: 6e6, fps: 30, vcodec: "h264", acodec: "aac", hasAudio: true };
const audio = { integratedLufs: -14, loudnessRange: 6, truePeakDb: -2, silence: [], silenceRatio: 0.02, loudnessTimeline: [] };
const cuts = [3, 6, 9, 12, 15, 18, 21, 24, 27].map((t) => ({ t, score: 0.5 }));

test("pesos somam 100", () => assert.equal(Object.values(WEIGHTS).reduce((a, b) => a + b, 0), 100));
test("faixas de nota", () => { assert.equal(band(95), "Excelente"); assert.equal(band(10), "Precisa de ajustes"); });
test("loudness: ideal 100, baixo penaliza", () => { assert.equal(loudnessScore(-14), 100); assert.ok(loudnessScore(-30)! < 40); assert.equal(loudnessScore(null), null); });
test("silêncio e ritmo", () => { assert.equal(silenceScore(0.05), 100); assert.ok(silenceScore(0.6) <= 35); assert.equal(shotLengthScore(3, 30), 100); assert.ok(shotLengthScore(20, 60) < 50); });
test("score local é parcial e interesse/compartilhamento neutros", () => {
  const rules = getPlatformRules().platforms;
  const stats = computeSignalStats(cuts, 30);
  const signals = { ...stats, audio } as any;
  const analysis = localAnalysis({ name: "x", info, signals: { ...stats, cuts } as any, transcript: null });
  const s = computeScoring({ info, signals, transcript: null, analysis, platforms: [rules.tiktok], primary: rules.tiktok });
  assert.equal(s.criteria.length, 8);
  assert.equal(s.criteria.find((c) => c.id === "interest")!.score, 50);
  assert.match(s.band, /parcial/);
  assert.ok(s.total >= 0 && s.total <= 100);
});
test("score com IA mistura medido + IA", () => {
  const rules = getPlatformRules().platforms;
  const stats = computeSignalStats(cuts, 30);
  const r = (n: number) => ({ score: n, strengths: ["a"], weaknesses: [], improvements: [] });
  const analysis: any = { engine: "ai", ratings: { hook: r(9), clarity: r(8), pacing: r(8), retention: r(7), interest: r(8), shareability: r(7) } };
  const s = computeScoring({ info, signals: { ...stats, audio } as any, transcript: null, analysis, platforms: [rules.tiktok], primary: rules.tiktok });
  assert.equal(s.criteria.find((c) => c.id === "interest")!.score, 80);
  assert.equal(s.criteria.find((c) => c.id === "hook")!.source, "blend");
  assert.ok(s.total > 70);
});
test("adequação à plataforma: horizontal falha, vertical ok", () => {
  const rule = getPlatformRules().platforms.instagram_reels;
  assert.ok(platformFit(info, rule).score > 90);
  assert.ok(platformFit({ ...info, width: 1920, height: 1080, aspect: "16:9" }, rule).score < 80);
  assert.equal(platformFit({ ...info, duration: 900 }, rule).checks.find((c) => c.id === "duration")!.status, "fail");
});
test("classificação de metadados", () => {
  assert.equal(classify("com.apple.quicktime.location.ISO6709", "+37.7-122.4/").category, "location");
  assert.equal(classify("com.apple.quicktime.make", "Apple").category, "device");
  assert.equal(classify("creation_time", "2026").category, "datetime");
  assert.equal(classify("copyright", "(c) x").level, "rights");
  assert.equal(classify("major_brand", "isom").level, "technical");
});
test("palavras-chave e hashtags", () => {
  const k = extractKeywords("Edição de vídeo exige ritmo. Edição de vídeo com cortes e edição limpa. Vídeo curto.", "pt");
  assert.ok(k.some((x) => /edição/.test(x.term)));
  assert.equal(toHashtag("edição de vídeo"), "#EdiçãoDeVídeo");
});
test("sanitização respeita limites da plataforma", () => {
  const yt = getPlatformRules().platforms.youtube_shorts;
  const out = sanitizeContent({ titles: [{ text: "x".repeat(200) }, { text: "Ok" }, { text: "ok" }], hashtags: { niche: ["a b c", "#Dicas", "#dicas", "x"], broad: ["#Viral", "#Fyp", "#Mais", "#Outra"] }, tags: ["A", "a", "b"] }, yt);
  assert.ok(out.titles!.every((t) => t.text.length <= 100));
  assert.equal(out.titles!.length, 2);
  const all = [...out.hashtags!.niche, ...out.hashtags!.broad];
  assert.ok(all.length <= yt.hashtags.max); assert.ok(all.every((h) => h.startsWith("#") && !/\s/.test(h)));
  assert.deepEqual(out.tags, ["a", "b"]);
});
test("validação de upload", () => {
  assert.equal(checkNameAndSize("a.MP4", 10), "mp4");
  assert.throws(() => checkNameAndSize("a.exe", 10), ValidationError);
  assert.throws(() => checkNameAndSize("a.mp4", 0), ValidationError);
  assert.throws(() => checkNameAndSize("a.mp4", 1e12), ValidationError);
});
