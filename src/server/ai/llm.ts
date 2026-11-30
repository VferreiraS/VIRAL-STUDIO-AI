import type { z } from "zod";
import { activeLlm } from "../config";
import { callAnthropic, type ImageBlock } from "./anthropic";
import { callOpenAICompat } from "./openai-compat";

export type StructuredCall<S extends z.ZodTypeAny> = {
  system: string; text: string; images?: { label: string; image: ImageBlock }[]; toolName: string; toolDescription: string; schema: S; maxTokens?: number; signal?: AbortSignal;
};

/** Ponto único de chamada à IA: despacha para o provedor ativo (Anthropic ou servidor compatível com OpenAI). */
export function callStructured<S extends z.ZodTypeAny>(opts: StructuredCall<S>) {
  const llm = activeLlm();
  if (!llm) throw new Error("Nenhum provedor de IA configurado");
  return llm.provider === "anthropic" ? callAnthropic(opts) : callOpenAICompat(opts);
}
