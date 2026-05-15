# Multi-stage build:
#  1. deps       — install ALL dependencies (incl. devDeps) for the build
#  2. build      — compile server (tsc) + bundle web (vite) + generate prisma client
#  3. runtime    — slim image with only production deps + compiled artefacts

ARG NODE_VERSION=20-alpine

# ─── 1. deps ────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
# `npm ci` is reproducible from the lockfile; falls back to install if absent.
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# ─── 2. build ───────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Belt-and-braces: ensure tsc starts from a clean slate. Without this, a
# stale `tsconfig.server.tsbuildinfo` leaking through .dockerignore (or any
# previously-cached `dist/`) makes tsc skip files it thinks are already
# emitted, producing a half-empty server/dist and an ERR_MODULE_NOT_FOUND
# at runtime.
RUN find . -name "*.tsbuildinfo" -delete && rm -rf server/dist web/dist
# Generate the Prisma client BEFORE compiling server — tsc needs the types.
RUN npx prisma generate
RUN npm run build

# ─── 3. runtime ─────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8765

# Production-only deps. Prisma's CLI is needed at runtime for `migrate deploy`.
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

# Bring in the built artefacts + prisma schema/migrations for migrate deploy.
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma

# Drop privileges. The default `node` user already exists in node:alpine.
RUN chown -R node:node /app
USER node

EXPOSE 8765

# `start:prod` runs `prisma migrate deploy` then boots the server. If migrations
# fail the container exits non-zero so the orchestrator retries.
CMD ["npm", "run", "start:prod"]
