import type { z } from "zod";
import { config } from "../config";
import { jsonSchemaOf } from "./schemas";
import type { ImageBlock } from "./anthropic";

/**
 * Cliente para QUALQUER servidor com a API "Chat Completions" da OpenAI — o padrão aberto usado por
 * Ollama (github.com/ollama/ollama), llama.cpp server (github.com/ggml-org/llama.cpp), vLLM (github.com/vllm-project/vllm),
 * LM Studio, LocalAI, e por serviços como Groq, OpenRouter, Together e o endpoint OpenAI-compatível do Gemini.
 *
 * Saída estruturada: tenta "tool calling" (confiável) e, se o servidor/modelo não suportar, cai para JSON-mode
 * (schema no prompt + parse tolerante). Tudo validado com Zod; 1 nova tentativa com o erro em caso de formato errado.
 */
type Mode = "tools" | "json";
const modeCache = new Map<string, Mode>();

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(t); } catch { /* tenta recortar o 1º objeto */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error("resposta sem JSON");
}

export async function callOpenAICompat<S extends z.ZodTypeAny>(opts: {
  system: string;
  text: string;
  images?: { label: string; image: ImageBlock }[];
  toolName: string;
  toolDescription: string;
  schema: S;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<{ data: z.infer<S>; model: string; usage: { input: number; output: number } }> {
  const o = config.llm.openai;
  if (!o.baseURL || !o.model) throw new Error("OPENAI_COMPAT_BASE_URL/OPENAI_COMPAT_MODEL não configurados");
  const jsonSchema = jsonSchemaOf(opts.schema);
  const key = `${o.baseURL}|${o.model}`;
  const userContent: unknown[] = [];
  if (o.vision) for (const im of opts.images ?? []) {
    userContent.push({ type: "text", text: im.label });
    userContent.push({ type: "image_url", image_url: { url: `data:${im.image.mediaType};base64,${im.image.data}` } });
  }
  userContent.push({ type: "text", text: opts.text + (o.vision || !opts.images?.length ? "" : "\n\n(Este provedor não recebe imagens: baseie-se na transcrição, no texto detectado por OCR e nos sinais medidos; deixe claro o que não pode ser afirmado sem ver o vídeo.)") });

  async function post(body: Record<string, unknown>) {
    const signal = opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(o.timeoutMs)]) : AbortSignal.timeout(o.timeoutMs);
    const res = await fetch(`${o.baseURL}/chat/completions`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", ...(o.apiKey ? { Authorization: `Bearer ${o.apiKey}` } : {}) },
      body: JSON.stringify({ model: o.model, temperature: 0.4, max_tokens: opts.maxTokens ?? 4096, ...body }),
    });
    if (!res.ok) throw Object.assign(new Error(`IA (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`), { status: res.status });
    return (await res.json()) as { model?: string; choices?: { message?: { content?: string | null; tool_calls?: { function?: { name?: string; arguments?: string } }[] } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  }

  const order: Mode[] = modeCache.get(key) === "json" ? ["json"] : ["tools", "json"];
  let lastErr = "";
  for (const mode of order) {
    const messages: { role: string; content: unknown }[] = [
      { role: "system", content: mode === "json" ? `${opts.system}\n\nResponda SOMENTE com um objeto JSON válido (sem texto fora do JSON) que obedeça a este JSON Schema:\n${JSON.stringify(jsonSchema)}` : opts.system },
      { role: "user", content: userContent },
    ];
    for (let attempt = 0; attempt < 2; attempt++) {
      let r;
      try {
        r = await post(mode === "tools"
          ? { messages, tools: [{ type: "function", function: { name: opts.toolName, description: opts.toolDescription, parameters: jsonSchema } }], tool_choice: { type: "function", function: { name: opts.toolName } } }
          : { messages, response_format: { type: "json_object" } });
      } catch (e) {
        const st = (e as { status?: number }).status;
        if (mode === "tools" && st && st >= 400 && st < 500) { lastErr = (e as Error).message; break; } // sem suporte a tools → tenta JSON-mode
        if (mode === "json" && st === 400 && attempt === 0) { // alguns servidores não aceitam response_format
          try { r = await post({ messages }); } catch (e2) { throw e2; }
        } else throw e;
      }
      const msg = r.choices?.[0]?.message;
      const call = msg?.tool_calls?.find((c) => c.function?.arguments)?.function?.arguments;
      let parsed: z.SafeParseReturnType<unknown, z.infer<S>> | null = null;
      try {
        const raw = call ? JSON.parse(call) : msg?.content ? extractJson(msg.content) : null;
        parsed = raw ? opts.schema.safeParse(raw) : null;
        if (!parsed) lastErr = "o modelo não devolveu JSON";
      } catch (e) { lastErr = (e as Error).message; }
      if (parsed?.success) {
        modeCache.set(key, mode);
        return { data: parsed.data, model: r.model ?? o.model, usage: { input: r.usage?.prompt_tokens ?? 0, output: r.usage?.completion_tokens ?? 0 } };
      }
      if (parsed && !parsed.success) lastErr = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      messages.push({ role: "assistant", content: msg?.content ?? call ?? "" });
      messages.push({ role: "user", content: `Saída inválida: ${lastErr}. Responda novamente com o JSON completo e correto.` });
    }
  }
  throw new Error(`A IA retornou um formato inesperado (${lastErr}).`);
}
