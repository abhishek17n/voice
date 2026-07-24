FROM node:20-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    openssl \
    ffmpeg \
    ca-certificates \
    curl \
    gnupg \
    apt-transport-https \
  && curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg \
    | gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" \
    > /etc/apt/sources.list.d/google-cloud-sdk.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends google-cloud-cli \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY . .
RUN npm run build
RUN chmod +x scripts/docker-entrypoint.sh scripts/refresh-gcp-id-token.sh

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NODE_ENV=production
ENV CLOUDSDK_CORE_DISABLE_PROMPTS=1

CMD ["./scripts/docker-entrypoint.sh"]
