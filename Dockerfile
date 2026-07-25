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
  # Debian's own postgresql-client package trails the postgres:16 server image
  # (bookworm ships client 15), and pg_dump refuses to talk to a newer server --
  # pull the matching client 16 from PGDG instead.
  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    | gpg --dearmor -o /usr/share/keyrings/postgresql.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
    > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends google-cloud-cli postgresql-client-16 \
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
