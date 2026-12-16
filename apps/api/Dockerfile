# syntax=docker/dockerfile:1
# API de QPass (NestJS + Prisma). Contexto de construcción: la raíz del repositorio.

# 1) base: sistema y dependencias completas, respetando package-lock.json
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY prisma/schema.prisma prisma/
# La base embebida es solo para ejecutar sin Docker: se descarta de la imagen.
RUN npm ci -w @gestion/api --include-workspace-root --no-audit --no-fund && rm -rf node_modules/@embedded-postgres
COPY apps/api apps/api
COPY prisma prisma
COPY scripts scripts

# 2) setup: tarea de un solo uso que aplica las migraciones y carga la demostración
FROM base AS setup
CMD ["node", "scripts/setup-db.mjs"]

# 3) build: compila TypeScript
FROM base AS build
RUN npm run build -w @gestion/api

# 4) produccion: solo dependencias de ejecución
FROM node:22-bookworm-slim AS produccion
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --ignore-scripts -w @gestion/api --include-workspace-root --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/apps/api/dist apps/api/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/src/main.js"]
