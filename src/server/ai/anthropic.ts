import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { config } from "../config";
import { jsonSchemaOf } from "./schemas";

let client: Anthropic | null = null;
function getClient() {
  if (!config.anthropic.apiKey) throw new Error("ANTHROPIC_API_KEY não configurada");
  client ??= new Anthropic({ apiKey: config.anthropic.apiKey, baseURL: config.anthropic.baseURL, maxRetries: 3, timeout: 4 * 60_000 });
  return client;
}
/** Para testes: descarta o cliente em cache. */
export const resetClient = () => { client = null; };

export type ImageBlock = { mediaType: "image/jpeg"; data: string };

/**
 * Chama o modelo forçando saída estruturada via tool use e valida com Zod.
 * Em caso de JSON fora do schema, faz UMA nova tentativa informando o erro ao modelo.
 */
export async function callStructured<S extends z.ZodTypeAny>(opts: {
  system: string;
  text: string;
  images?: { label: string; image: ImageBlock }[];
  toolName: string;
  toolDescription: string;
  schema: S;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<{ data: z.infer<S>; model: string; usage: { input: number; output: number } }> {
  const c = getClient();
  const content: Anthropic.ContentBlockParam[] = [];
  for (const im of opts.images ?? []) {
    content.push({ type: "text", text: im.label });
    content.push({ type: "image", source: { type: "base64", media_type: im.image.mediaType, data: im.image.data } });
  }
  content.push({ type: "text", text: opts.text });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content }];
  const tools: Anthropic.Tool[] = [{ name: opts.toolName, description: opts.toolDescription, input_schema: jsonSchemaOf(opts.schema) }];

  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await c.messages.create(
      {
        model: config.anthropic.model,
        max_tokens: opts.maxTokens ?? 8000,
        system: opts.system,
        messages,
        tools,
        tool_choice: { type: "tool", name: opts.toolName },
      },
      { signal: opts.signal },
    );
    const use = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === opts.toolName);
    const parsed = use ? opts.schema.safeParse(use.input) : null;
    if (parsed?.success) {
      return { data: parsed.data, model: res.model, usage: { input: res.usage.input_tokens, output: res.usage.output_tokens } };
    }
    lastErr = use ? parsed!.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : "o modelo não chamou a ferramenta";
    messages.push({ role: "assistant", content: res.content });
    if (use) {
      messages.push({
        role: "user",
        content: [{ type: "tool_result", tool_use_id: use.id, is_error: true, content: `Saída inválida: ${lastErr}. Chame a ferramenta novamente com todos os campos obrigatórios corretos.` }],
      });
    } else {
      messages.push({ role: "user", content: `Você deve responder chamando a ferramenta ${opts.toolName}.` });
    }
  }
  throw new Error(`A IA retornou um formato inesperado (${lastErr}).`);
}
