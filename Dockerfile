# PX Engine — tek servis: panel + API + arka plan işçisi
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @px/api exec prisma generate \
 && pnpm --filter @px/web build \
 && pnpm --filter @px/api build
ENV NODE_ENV=production \
    WEB_DIST=/app/apps/web/dist \
    PX_EMBEDDED_WORKER=1
WORKDIR /app/apps/api
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx prisma/seed.ts && node dist/main.js"]
