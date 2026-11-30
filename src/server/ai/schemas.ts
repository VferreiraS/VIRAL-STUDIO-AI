import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

const str = z.string().max(600);
const strs = (n = 12) => z.array(str).max(n).default([]);
const rating = z.object({
  score: z.number().describe("0 a 10 (pode usar decimais)"),
  strengths: strs(5),
  weaknesses: strs(5),
  improvements: strs(5),
});

export const AnalysisSchema = z.object({
  summary: z.string().max(1500).describe("Resumo objetivo do que acontece no vídeo inteiro (3–5 frases)"),
  mainSubject: str,
  niche: str,
  audience: str.describe("Público potencial"),
  tone: str,
  style: str.describe("Estilo de produção/edição"),
  people: strs(8).describe("Pessoas/personagens visíveis (descrições, sem identificar pessoas reais pelo rosto)"),
  objects: strs(15).describe("Objetos e elementos relevantes reconhecidos"),
  scenes: z.array(z.object({ start: z.number(), end: z.number(), description: str })).max(20).default([]),
  onScreenText: z.array(z.object({ time: z.number(), text: str })).max(20).default([]).describe("Textos legíveis nos quadros (OCR). Só o que realmente aparece."),
  events: strs(10).describe("Acontecimentos principais em ordem"),
  curiosityElements: strs(8),
  dropoffRisks: z.array(z.object({ time: z.number(), reason: str })).max(8).default([]),
  keyMoments: z.array(z.object({ time: z.number(), label: str, why: str })).max(8).default([]),
  retentionAnalysis: z.string().max(1200),
  ratings: z.object({ hook: rating, clarity: rating, pacing: rating, retention: rating, interest: rating, shareability: rating }),
});
export type AnalysisOut = z.infer<typeof AnalysisSchema>;

const CAPTION_STYLES = ["curta", "envolvente", "cta", "plataforma"] as const;
const titled = z.object({ text: z.string().max(200), rationale: z.string().max(240).default("") });

export const catSchemas = {
  titles: z.array(titled).describe("Pelo menos 5 títulos curtos e fiéis ao conteúdo"),
  captions: z.array(z.object({ style: z.enum(CAPTION_STYLES), text: z.string().max(2500) })).describe("Uma legenda de cada estilo: curta, envolvente, cta (com chamada para interação), plataforma (adaptada ao formato da rede)"),
  hashtags: z.object({ niche: z.array(z.string().max(60)).describe("específicas do nicho/assunto"), broad: z.array(z.string().max(60)).describe("de alcance mais amplo, ainda relevantes") }),
  tags: z.array(z.string().max(80)).describe("palavras-chave e termos relacionados para descoberta/busca"),
  cta: z.object({ comments: strs(6).describe("perguntas para estimular comentários"), share: strs(6).describe("chamadas para compartilhar/enviar"), interaction: strs(6).describe("incentivos a salvar, seguir, responder") }),
  recommendations: z.array(z.string().max(400)).describe("recomendações específicas desta plataforma para este vídeo"),
  formatNotes: z.array(z.string().max(300)).describe("observações de formato (proporção, duração, capa, texto na tela, áudio)"),
} as const;
export type CatKey = keyof typeof catSchemas;
export const ALL_CATS = Object.keys(catSchemas) as CatKey[];

export function contentSchema(platformIds: string[], cats: CatKey[]) {
  const per = z.object(Object.fromEntries(cats.map((c) => [c, catSchemas[c]])) as Record<string, z.ZodTypeAny>);
  return z.object({ platforms: z.object(Object.fromEntries(platformIds.map((p) => [p, per])) as Record<string, z.ZodTypeAny>) });
}

export function jsonSchemaOf(schema: z.ZodTypeAny) {
  const js = zodToJsonSchema(schema, { $refStrategy: "none", target: "jsonSchema7" }) as Record<string, unknown>;
  delete js.$schema;
  return js as { type: "object"; [k: string]: unknown };
}
