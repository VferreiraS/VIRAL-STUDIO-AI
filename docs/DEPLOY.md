# Como acessar o Viral Studio AI no iPhone

O site é um **servidor** (usa FFmpeg, disco e processamento em segundo plano). Por isso **não roda** em GitHub Pages, Vercel ou Netlify.
Você precisa de uma máquina ligada que o iPhone alcance por **HTTPS** (o Safari só libera instalação como app, compartilhar arquivos e manter a tela acesa em HTTPS).

## A) Testar hoje — seu computador + túnel HTTPS (≈ 10 min)
Requisitos no computador: Node 20+, FFmpeg (`brew install ffmpeg` / `winget install ffmpeg` / `apt install ffmpeg`), Git.
```bash
git clone -b claude/viral-studio-ai-niy6fi https://github.com/VferreiraS/ESTOQUE-99.git
cd ESTOQUE-99/viral-studio
npm install && npm run build
ALLOW_REGISTRATION=first npm start          # sobe em http://localhost:3000
```
Em **outro terminal**, abra o túnel (grátis, sem conta): `cloudflared tunnel --url http://localhost:3000` (instale com `brew install cloudflared`).
Ele imprime um endereço `https://….trycloudflare.com` — **abra esse endereço no Safari do iPhone**, crie sua conta (o primeiro cadastro é o seu; depois o cadastro fecha) e toque em Compartilhar → *Adicionar à Tela de Início*.
O endereço muda a cada vez e só funciona com o computador ligado. Alternativa privada e fixa: [Tailscale](https://tailscale.com) (`tailscale serve`) — só os seus aparelhos acessam.

## B) Servidor 24 h — VPS + Docker (≈ 20 min, a partir de ~US$ 5/mês)
1. Crie um servidor Linux (Hetzner, DigitalOcean, Oracle Free…), com 2+ CPU, 4 GB RAM e disco para seus vídeos; instale Docker.
2. Aponte um domínio (registro A) para o IP do servidor.
3. No servidor:
```bash
git clone -b claude/viral-studio-ai-niy6fi https://github.com/VferreiraS/ESTOQUE-99.git && cd ESTOQUE-99/viral-studio
cp .env.example .env            # opcional: coloque chaves de IA (ANTHROPIC_API_KEY ou OPENAI_COMPAT_*)
DOMAIN=app.seudominio.com docker compose up -d --build
```
O Caddy obtém o certificado HTTPS sozinho. Abra `https://app.seudominio.com` no iPhone. Dados (banco, vídeos, modelos) ficam no volume `viral-data` — faça backup dele.

## C) Plataformas que constroem a partir do GitHub (Railway, Render, Fly.io…)
Aponte para este repositório/branch, **diretório raiz `viral-studio`** (usa o `Dockerfile`), adicione um **volume persistente montado em `/data`**, porta `3000`, verificação de saúde `/api/health`. Elas já entregam HTTPS. Procure um plano com disco persistente e ≥ 2 GB de RAM; as telas dessas plataformas mudam com frequência.

## Instalar no iPhone
Safari → abra o endereço → **Compartilhar** → **Adicionar à Tela de Início**. Abra pelo ícone.

## Segurança ao expor na internet
- `ALLOW_REGISTRATION=first` (padrão da imagem Docker): só o primeiro cadastro é aceito. Use `closed` para nunca aceitar novos.
- Use senha forte; todo o acesso exige login e os vídeos são privados por usuário.
- Sem chave de IA o site funciona em modo parcial (medições, OCR, transcrição local, limpeza de metadados). Para a análise criativa, configure `ANTHROPIC_API_KEY` ou um servidor compatível com OpenAI (veja `.env.example`).

## Problemas comuns
- **Login não "gruda" no iPhone**: você abriu por `http://`. Use o endereço `https://` do túnel/domínio.
- **Upload grande falha**: proxy com limite de corpo/tempo; libere ≥ 5 MB por requisição (o app envia em blocos de 4 MB).
- **Transcrição lenta**: use `WHISPER_MODEL=tiny` ou `base`, ou uma API de transcrição.
