# Viral Studio AI — imagem de produção (Debian bookworm: Node 22 + FFmpeg + ExifTool/Perl + Python opcional p/ Whisper local)
# Build:  docker build -t viral-studio .          (sem Whisper local: --build-arg WHISPER=false)
# Run:    docker run -p 3000:3000 -v viral-data:/data viral-studio
FROM node:22-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
ARG WHISPER=true
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg perl python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app /app
# transcrição local (faster-whisper); o modelo é baixado na 1ª transcrição e guardado em /data/models
RUN if [ "$WHISPER" = "true" ]; then python3 -m venv .venv && .venv/bin/pip install --no-cache-dir -r requirements-local.txt; fi
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 DATA_DIR=/data ALLOW_REGISTRATION=first
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
USER node
CMD ["npm", "start"]
