# Viral Studio AI

Análise e otimização de vídeos para Instagram/Facebook Reels, TikTok e YouTube Shorts: upload real em chunks, pipeline FFmpeg, análise multimodal por IA, transcrição, Viral Potential Score transparente, geração de títulos/legendas/hashtags/tags/CTA por plataforma e remoção **verificada** de metadados privados.

## Executar
```bash
cd viral-studio
cp .env.example .env.local     # preencha as chaves (opcional, veja abaixo)
npm install
npm run build && npm start      # http://localhost:3000   (dev: npm run dev)
```
Requisitos: Node 20+, **FFmpeg/FFprobe** no PATH (com libx264/libmp3lame). Atrás de HTTP (sem TLS) local use `INSECURE_COOKIES=1`; em produção use HTTPS.

## Integrações externas (chaves só no servidor)
| Variável | Função | Sem ela |
|---|---|---|
| `ANTHROPIC_API_KEY` (+`ANTHROPIC_MODEL`) | Análise visual/qualitativa e geração de textos (tool-use com schema validado) | Motor local básico: só medições FFmpeg; textos por modelos simples; nota "parcial". Sinalizado na UI |
| `TRANSCRIBE_API_KEY` (+`TRANSCRIBE_BASE_URL`, `TRANSCRIBE_MODEL`) | Transcrição (Whisper/OpenAI ou Groq) | Sem transcrição/idioma/palavras-chave da fala |

Metadados, cenas, loudness, silêncio, miniaturas, upload, histórico e limpeza **não dependem de API externa**.

## Arquitetura
`src/app` (UI + rotas API) · `src/server/media` (ffprobe, validação, cenas, áudio, quadros) · `src/server/metadata` (inspeção EXIF/XMP/IPTC/atoms + limpeza + verificação) · `src/server/ai` (Anthropic, transcrição, motor local) · `src/server/pipeline.ts` + `queue.ts` (jobs persistentes em SQLite, worker em background, cancelamento, retomada após reinício, retenção) · `src/config/platforms.json` (regras por plataforma, sobrescreva em `DATA_DIR/platform-rules.json`).

## Segurança e LGPD
Senhas bcrypt; sessão em cookie httpOnly/SameSite com hash no banco; rate limit de login; checagem de Origin (CSRF); todos os dados filtrados por `user_id`; extensão + assinatura binária + ffprobe validam uploads; ffmpeg sem shell e com `-protocol_whitelist file`; caminhos derivados só de IDs; limites de tamanho/duração/cota; CSP e headers. Vídeos privados, retenção configurável (7/30/90 dias/manual), exclusão com sobrescrita, exportação JSON e exclusão de conta.

## Testes
`npm test` (unitários) · `BASE=http://localhost:3000 node tests/e2e.mjs` (API ponta a ponta; `EXPECT_AI=1` com `node tests/mock-ai.mjs` simulando as APIs) · `node tests/ui-smoke.cjs [mobile]` (Playwright).
