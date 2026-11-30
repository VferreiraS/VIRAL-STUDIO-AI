// Servidor simulado: API de mensagens (Anthropic) + transcrição (Whisper). Usado só em testes de integração.
import http from "node:http";
const PORT = Number(process.env.MOCK_PORT || 4100);
let n = 0;
export const seen = { messages: [], transcriptions: 0 };

const rating = (s) => ({ score: s, strengths: ["Gancho visual forte nos primeiros quadros"], weaknesses: ["Pausa longa no meio"], improvements: ["Corte o silêncio entre 3 e 5 s"] });
const analysis = () => ({
  summary: "Sequência de cenas coloridas com transição entre três blocos e uma pausa de áudio no meio.", mainSubject: "Teste de cores e padrões", niche: "tecnologia / produção de vídeo", audience: "criadores de conteúdo iniciantes", tone: "didático", style: "cortes secos com fundo sólido",
  people: [], objects: ["fundo vermelho", "fundo azul", "padrão de teste"], scenes: [{ start: 0, end: 3, description: "Fundo vermelho" }, { start: 3, end: 6, description: "Fundo azul" }, { start: 6, end: 10, description: "Padrão de teste com relógio" }],
  onScreenText: [{ time: 7, text: "00:03" }], events: ["Troca de cor aos 3 s", "Troca para padrão aos 6 s"], curiosityElements: ["Contagem regressiva no padrão de teste"],
  dropoffRisks: [{ time: 3, reason: "Silêncio de 2 s" }], keyMoments: [{ time: 6, label: "Padrão de teste", why: "Maior mudança visual" }], retentionAnalysis: "Boa variação visual; o silêncio central pode derrubar a retenção.",
  ratings: { hook: rating(7), clarity: rating(6.5), pacing: rating(7.5), retention: rating(6), interest: rating(5.5), shareability: rating(5) },
});
const hashtags = (p) => ({ niche: ["#EdicaoDeVideo", "#TesteDeCores", "#Producao"], broad: ["#fyp", "#dicas", "#video"] });
const perPlatform = (pid, cats) => {
  const all = {
    titles: [1, 2, 3, 4, 5, 6].map((i) => ({ text: `${pid.toUpperCase()} título ${++n}: cores e cortes em 10 segundos`.padEnd(i === 6 ? 140 : 0, "x"), rationale: "Fiel ao conteúdo" })),
    captions: ["curta", "envolvente", "cta", "plataforma"].map((style) => ({ style, text: `Legenda ${style} (${pid}) #${n}` })),
    hashtags: hashtags(pid), tags: ["edição de vídeo", "teste de cores", "cortes", "áudio"],
    cta: { comments: ["Qual cor você preferiu?"], share: ["Envie para um amigo editor"], interaction: ["Salve para testar depois"] },
    recommendations: [`Dica específica para ${pid}`], formatNotes: ["Mantenha 9:16"],
  };
  return Object.fromEntries(cats.map((c) => [c, all[c]]));
};

http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (req.url.startsWith("/v1/messages")) {
      const j = JSON.parse(body.toString());
      const tool = j.tools[0];
      const imgs = j.messages[0].content.filter((b) => b.type === "image").length;
      seen.messages.push({ tool: tool.name, images: imgs, key: req.headers["x-api-key"] });
      let input;
      if (tool.name === "submit_analysis") input = analysis();
      else {
        const props = tool.input_schema.properties.platforms.properties;
        input = { platforms: Object.fromEntries(Object.entries(props).map(([pid, sch]) => [pid, perPlatform(pid, Object.keys(sch.properties))])) };
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: "msg_x", type: "message", role: "assistant", model: j.model, stop_reason: "tool_use", content: [{ type: "tool_use", id: "tu_1", name: tool.name, input }], usage: { input_tokens: 100, output_tokens: 50 } }));
    }
    if (req.url.startsWith("/v1/chat/completions") || req.url.startsWith("/chat/completions")) {
      const j = JSON.parse(body.toString());
      const noTools = process.env.MOCK_NO_TOOLS === "1";
      seen.messages.push({ compat: true, model: j.model, tools: !!j.tools, auth: req.headers.authorization ?? null, images: JSON.stringify(j.messages).split('"image_url"').length - 1, json_mode: j.response_format?.type ?? null });
      if (j.tools && noTools) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: { message: "tools not supported" } })); }
      let name, input;
      const sys = String(j.messages[0].content);
      const wantsAnalysis = j.tools ? j.tools[0].function.name === "submit_analysis" : sys.includes('"retentionAnalysis"');
      if (wantsAnalysis) { name = "submit_analysis"; input = analysis(); for (const k of Object.keys(input.ratings)) input.ratings[k].score *= process.env.MOCK_SCALE100 === "1" ? 10 : 1; }
      else {
        name = "submit_content";
        const schema = j.tools ? j.tools[0].function.parameters : JSON.parse(sys.slice(sys.indexOf('{"type"')));
        const props = schema.properties.platforms.properties;
        input = { platforms: Object.fromEntries(Object.entries(props).map(([pid, sch]) => [pid, perPlatform(pid, Object.keys(sch.properties))])) };
      }
      const message = j.tools ? { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name, arguments: JSON.stringify(input) } }] } : { role: "assistant", content: "```json\n" + JSON.stringify(input) + "\n```" };
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: j.model, choices: [{ index: 0, message, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    }
    if (req.url.startsWith("/audio/transcriptions")) {
      seen.transcriptions++;
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ language: "portuguese", text: "x", segments: [{ start: 0.2, end: 2.8, text: "Olá pessoal, hoje vamos testar edição de vídeo com cores e cortes.", no_speech_prob: 0.01, avg_logprob: -0.2 }, { start: 5.1, end: 9.5, text: "Edição de vídeo exige ritmo, cortes e áudio limpo para segurar a atenção.", no_speech_prob: 0.02, avg_logprob: -0.3 }, { start: 9.6, end: 9.9, text: "obrigado", no_speech_prob: 0.95, avg_logprob: -1.5 }] }));
    }
    if (req.url === "/_seen") { res.writeHead(200); return res.end(JSON.stringify(seen)); }
    res.writeHead(404); res.end("{}");
  });
}).listen(PORT, () => console.log("mock ai on", PORT));
