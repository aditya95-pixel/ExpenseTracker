# syntax=docker/dockerfile:1
#
# One image serves everything: the Express API plus the built React app (single origin, so the httpOnly
# session cookie needs no CORS or cross-site cookie tricks). Build context is the repository root.

# ---- shared base: Debian slim + OpenSSL (Prisma's query engine needs it) ---------------------------------
FROM node:24-slim AS base
RUN apt-get update -y \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# ---- 1. build the React client ----------------------------------------------------------------------------
FROM base AS client-build
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ---- 2. compile the API (TypeScript -> dist) ---------------------------------------------------------------
FROM base AS server-build
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
RUN npx prisma generate && npm run build

# ---- 3. runtime image: production dependencies only --------------------------------------------------------
FROM base AS runtime
ENV NODE_ENV=production \
    STATIC_DIR=/app/public
WORKDIR /app

COPY server/package.json server/package-lock.json ./
# `prisma` (CLI) is a regular dependency on purpose: the container applies migrations at startup.
RUN npm ci --omit=dev
COPY server/prisma ./prisma
RUN npx prisma generate

COPY --from=server-build /app/server/dist ./dist
COPY --from=client-build /app/client/dist ./public

# Never run as root. The `node` user already exists in the official image.
RUN chown -R node:node /app
USER node

# Render injects PORT (default 10000); the app reads it. 4000 is the fallback for local runs.
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD node -e "fetch('http://localhost:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Apply pending migrations, then start. `exec` makes node PID 1 so it receives SIGTERM for graceful shutdown.
# Requires DATABASE_URL, DIRECT_URL (direct, non-pooled, used by migrate) and JWT_SECRET in the environment.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/index.js"]
