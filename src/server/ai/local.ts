import type { Analysis, PlatformContent, Rating, Signals, Transcript } from "@/lib/types";
import type { MediaInfo } from "../media/probe";
import type { PlatformRule } from "../platforms";
import { fmt } from "../platforms";
import { extractKeywords, toHashtag } from "./keywords";

/**
 * Motor local (sem IA): usa APENAS sinais reais medidos pelo FFmpeg e a transcrição (se houver).
 * É um modo básico e transparente — a interface sinaliza quando ele foi usado.
 */
const emptyRating = (): Rating => ({ score: 5, strengths: [], weaknesses: [], improvements: [] });

export function localAnalysis(opts: { name: string; info: MediaInfo; signals: Pick<Signals, "shotCount" | "avgShotLength" | "cuts" | "cutsPerMinute">; transcript: Transcript | null; ocr?: { time: number; text: string }[] }): Analysis {
  const { info, signals, transcript, name } = opts;
  const ocr = opts.ocr ?? [];
  const ocrTopics = extractKeywords(ocr.map((o) => o.text).join(". "), transcript?.language, 3).map((k) => k.term);
  const topics = (transcript?.keywords.slice(0, 3).map((k) => k.term) ?? []).concat(ocrTopics).slice(0, 3);
  const subject = topicFromOcr(ocr) ?? topics[0] ?? cleanName(name);
  const bits = [
    `Vídeo ${info.aspect} de ${fmt(info.duration)} com ${signals.shotCount} plano(s).`,
    ocr.length ? `Texto na tela: “${ocr.slice(0, 3).map((o) => o.text).join(" · ").slice(0, 160)}”.` : "",
    transcript?.status === "ok" ? `Fala em ${transcript.language ?? "idioma não identificado"}; temas recorrentes: ${topics.join(", ") || "n/d"}.` : "Sem transcrição disponível.",
    "Análise visual detalhada requer a IA multimodal (não configurada ou indisponível nesta execução).",
  ];
  return {
    engine: "local",
    summary: bits.filter(Boolean).join(" "),
    mainSubject: subject, niche: topics[1] ?? "não identificado sem IA", audience: "não avaliado sem IA", tone: "não avaliado sem IA", style: "não avaliado sem IA",
    people: [], objects: [], scenes: [], onScreenText: ocr, events: [], curiosityElements: [], dropoffRisks: [],
    keyMoments: signals.cuts.sort((a, b) => b.score - a.score).slice(0, 4).sort((a, b) => a.t - b.t).map((c) => ({ time: c.t, label: "Mudança de cena", why: `Corte detectado (intensidade ${(c.score * 100).toFixed(0)}%)` })),
    retentionAnalysis: "Estimativa baseada apenas em duração, ritmo de cortes e silêncio.",
    ratings: { hook: emptyRating(), clarity: emptyRating(), pacing: emptyRating(), retention: emptyRating(), interest: emptyRating(), shareability: emptyRating() },
  };
}

export const cleanName = (n: string) => n.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_\-.]+/g, " ").replace(/\b(img|vid|mov|video|copy)\b\s*\d*/gi, "").trim() || "este vídeo";

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = <T,>(arr: T[], rnd: () => number) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** Título que aparece na tela (sequência inicial de palavras em CAIXA ALTA, ou as 4 primeiras palavras) vira o tema do vídeo. */
export function topicFromOcr(ocr: { text: string }[]): string | null {
  for (const o of ocr) {
    const up = o.text.match(/^((?:\p{Lu}{2,}\s+){1,4})/u)?.[1]?.trim();
    const t = (up && up.split(/\s+/).length >= 2 ? up : o.text.split(/\s+/).slice(0, 4).join(" ")).trim();
    if (t.length >= 6) return t.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
  }
  return null;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function localContent(opts: { analysis: Analysis; transcript: Transcript | null; name: string; platform: PlatformRule; lang: string; seed: number }): PlatformContent {
  const { analysis, transcript, platform, seed } = opts;
  const en = opts.lang.startsWith("en");
  const rnd = mulberry32(seed);
  const topic = cap(analysis.mainSubject || cleanName(opts.name));
  const kws = [...(transcript?.keywords.map((k) => k.term) ?? []), ...extractKeywords(analysis.onScreenText.map((o) => o.text).join(". "), transcript?.language, 6).map((k) => k.term)];

  const titlesPt = [
    `${topic}: o essencial, direto ao ponto`, `Como ${topic.toLowerCase()} funciona na prática`, `${topic} em poucos segundos`,
    `Veja isto antes de começar com ${topic.toLowerCase()}`, `${topic}: o que você precisa saber`, `${topic} — assista até o fim`,
    `O passo a passo de ${topic.toLowerCase()}`, `Tudo sobre ${topic.toLowerCase()} sem enrolação`,
  ];
  const titlesEn = [
    `${topic}: the essentials, straight to the point`, `How ${topic.toLowerCase()} works in practice`, `${topic} in a few seconds`,
    `Watch this before you start with ${topic.toLowerCase()}`, `${topic}: what you need to know`, `${topic} — watch till the end`,
  ];
  let titles = shuffle(en ? titlesEn : titlesPt, rnd).slice(0, 6).map((text) => ({ text, rationale: "Gerado localmente a partir do tema principal (sem IA)." }));
  if (platform.titleMax) titles = titles.map((t) => ({ ...t, text: t.text.slice(0, platform.titleMax) }));

  const tagSet = [...new Set(kws.flatMap((k) => (k.includes(" ") ? [k, ...k.split(" ")] : [k])))].slice(0, 12);
  const niche = tagSet.map(toHashtag).filter(Boolean).slice(0, 5);
  const broad = (en ? ["fyp", "viral", "tips"] : ["dicas", "viral", "foryou"]).map((h) => "#" + h);
  const q = en ? `What do you think about ${topic.toLowerCase()}?` : `O que você acha sobre ${topic.toLowerCase()}? Conta nos comentários.`;
  const captions = en
    ? [
        { style: "curta", text: `${topic}, in short.` },
        { style: "envolvente", text: `Here is ${topic.toLowerCase()} the way it really happens. Watch to the end.` },
        { style: "cta", text: `${q} Save this for later.` },
        { style: "plataforma", text: `${topic} · ${platform.short}` },
      ]
    : [
        { style: "curta", text: `${topic}, direto ao ponto.` },
        { style: "envolvente", text: `Aqui está ${topic.toLowerCase()} do jeito que realmente acontece. Vale assistir até o fim.` },
        { style: "cta", text: `${q} Salve para ver depois.` },
        { style: "plataforma", text: `${topic} · ${platform.short}` },
      ];
  return {
    titles,
    captions,
    hashtags: { niche, broad },
    tags: tagSet.length ? tagSet : [topic.toLowerCase()],
    cta: en
      ? { comments: [q], share: ["Send this to someone who needs it."], interaction: ["Save it and follow for more."] }
      : { comments: [q], share: ["Envie para alguém que precisa ver isso."], interaction: ["Salve e siga para ver mais."] },
    recommendations: [...platform.tips],
    formatNotes: [`Proporção ideal ${platform.aspect}; duração ideal ${fmt(platform.idealDuration[0])}–${fmt(platform.idealDuration[1])}.`],
  };
}
