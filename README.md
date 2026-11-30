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

## Projetos open-source integrados (GitHub)
Tudo abaixo roda **no seu servidor, sem chave de API** (exceto IA criativa, que aceita um servidor local também):

| Projeto | Para quê | Onde |
|---|---|---|
| [ExifTool](https://github.com/exiftool/exiftool) (`exiftool-vendored`) | Segunda leitura independente de EXIF/XMP/IPTC/QuickTime, **antes e depois** da limpeza | `src/server/metadata/exiftool.ts` |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Transcrição local (idioma, tempos, palavras-chave); o áudio não sai do servidor | `scripts/transcribe_local.py`, `src/server/ai/whisper-local.ts` |
| [Tesseract](https://github.com/tesseract-ocr/tesseract) (`tesseract.js`) | OCR do texto na tela; ancora a IA (sem inventar texto) e alimenta o modo sem IA | `src/server/ai/ocr.ts` |
| [Ollama](https://github.com/ollama/ollama) / [llama.cpp](https://github.com/ggml-org/llama.cpp) / [vLLM](https://github.com/vllm-project/vllm) | IA multimodal autohospedada via API compatível com OpenAI (também Groq, OpenRouter, Gemini…) | `src/server/ai/openai-compat.ts` |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) | Cenas, loudness, silêncio, quadros, remux | `src/server/media/*` |

```bash
npm run setup:local-ai        # cria .venv, instala faster-whisper e pré-baixa o modelo (WHISPER_MODEL=base|small|…)
```
Com `TRANSCRIBE_PROVIDER=auto` (padrão) a transcrição local é usada se estiver instalada; senão a API (`TRANSCRIBE_API_KEY`). Para IA autohospedada: `OPENAI_COMPAT_BASE_URL=http://localhost:11434/v1 OPENAI_COMPAT_MODEL=qwen2.5vl:7b` (veja `.env.example`). O Perfil → Integrações mostra o estado de cada peça e os créditos/licenças.

## Integrações externas (chaves só no servidor)
| Variável | Função | Sem ela |
|---|---|---|
| `ANTHROPIC_API_KEY` (+`ANTHROPIC_MODEL`) **ou** `OPENAI_COMPAT_*` | Análise visual/qualitativa e geração de textos (saída estruturada validada com Zod) | Motor local básico: medições FFmpeg + OCR + fala; textos por modelos simples; nota "parcial". Sinalizado na UI |
| `TRANSCRIBE_API_KEY` (+`TRANSCRIBE_BASE_URL`, `TRANSCRIBE_MODEL`) | Transcrição por API (Whisper/OpenAI ou Groq) — alternativa ao faster-whisper local | Sem transcrição se o faster-whisper também não estiver instalado |

Metadados, cenas, loudness, silêncio, miniaturas, upload, histórico e limpeza **não dependem de API externa**.

## Arquitetura
`src/app` (UI + rotas API) · `src/server/media` (ffprobe, validação, cenas, áudio, quadros) · `src/server/metadata` (inspeção EXIF/XMP/IPTC/atoms + limpeza + verificação) · `src/server/ai` (Anthropic, transcrição, motor local) · `src/server/pipeline.ts` + `queue.ts` (jobs persistentes em SQLite, worker em background, cancelamento, retomada após reinício, retenção) · `src/config/platforms.json` (regras por plataforma, sobrescreva em `DATA_DIR/platform-rules.json`).

## Segurança e LGPD
Senhas bcrypt; sessão em cookie httpOnly/SameSite com hash no banco; rate limit de login; checagem de Origin (CSRF); todos os dados filtrados por `user_id`; extensão + assinatura binária + ffprobe validam uploads; ffmpeg sem shell e com `-protocol_whitelist file`; caminhos derivados só de IDs; limites de tamanho/duração/cota; CSP e headers. Vídeos privados, retenção configurável (7/30/90 dias/manual), exclusão com sobrescrita, exportação JSON e exclusão de conta.

## Testes
`npm test` (unitários) · `BASE=http://localhost:3000 node tests/e2e.mjs` (API ponta a ponta; `EXPECT_AI=1` com `node tests/mock-ai.mjs` simulando as APIs) · `node tests/ui-smoke.cjs [mobile]` (Playwright).

## iPhone 14 (alvo principal)
- **Navegação inferior** com 5 áreas (Início · Projetos · **Novo vídeo** · Histórico · Perfil), safe areas, alvos ≥ 44 pt, inputs de 16 px (sem zoom do Safari), bottom sheets, retrato e paisagem.
- **Upload**: botão *Galeria de Fotos* (`accept="video/*"`) e *Arquivos · iCloud Drive* (extensões explícitas); envio em blocos de 4 MB (testado até ~2 GB com RAM do servidor estável), Wake Lock, espera automática da rede e retomada do byte exato; “Pausar e sair” guarda o progresso no servidor e o cartão “Envio interrompido” permite retomar mesmo após fechar o Safari.
- **Processamento 100% no servidor**; ao voltar do segundo plano a tela se atualiza na hora (`visibilitychange`/`pageshow`/`online`).
- **PWA**: manifest (standalone, ícones incl. maskable, atalhos), splash do iPhone 14, Service Worker (cache de assets estáticos, página offline, nunca cacheia `/api`). Instalação: Safari → Compartilhar → Adicionar à Tela de Início (guia no Perfil).
- **Saída**: baixar o MP4 processado (nome ASCII) ou *Salvar nas Fotos / Compartilhar* (Web Share, até 250 MB).
- Atrás de proxy reverso, libere corpos de ≥ 5 MB (`client_max_body_size`) e timeouts de ≥ 60 s.
- Teste: `node tests/iphone.cjs` (Chromium emulando iPhone 14). Safari/WebKit real não roda no ambiente de CI usado aqui.
