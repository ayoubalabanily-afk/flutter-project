
# ---------- Build Stage ----------
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install OpenSSL for Prisma
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# Copy workspace configuration and lockfile
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/backend/package.json ./apps/backend/package.json

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy backend source and Prisma schema
COPY apps/backend ./apps/backend

# Generate Prisma Client
RUN pnpm --filter backend prisma:generate

# Build NestJS application
RUN pnpm --filter backend build


# ---------- Production Stage ----------
FROM node:20-bookworm-slim AS production

ENV NODE_ENV=production

WORKDIR /app

# Install OpenSSL runtime libraries for Prisma
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Run as a non-root user
RUN groupadd --system mishwar \
    && useradd --system --gid mishwar --create-home mishwar

# Copy workspace runtime files and dependencies
COPY --from=builder --chown=mishwar:mishwar /app/node_modules ./node_modules
COPY --from=builder --chown=mishwar:mishwar /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=builder --chown=mishwar:mishwar /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=builder --chown=mishwar:mishwar /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder --chown=mishwar:mishwar /app/apps/backend/prisma ./apps/backend/prisma

USER mishwar

WORKDIR /app/apps/backend

EXPOSE 3000

# Resolve the failed migration, deploy corrected migrations, then start the API
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate resolve --rolled-back 20261223000000_add_outbox_event && ./node_modules/.bin/prisma migrate deploy && exec node dist/main"]
