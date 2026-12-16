# syntax=docker/dockerfile:1
# Imagen única para publicar QPass en un hosting (Render, Railway, un VPS…): la API entrega también la web.
# Para ejecutar todo en tu computadora usa docker-compose.yml, que construye un contenedor por servicio.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY prisma/schema.prisma prisma/
RUN npm ci --no-audit --no-fund && rm -rf node_modules/@embedded-postgres && npm cache clean --force
COPY . .
RUN npm run build
ENV NODE_ENV=production WEB_DIST=/app/apps/web/dist TRUST_PROXY=1 DEMO_OUTPUT_DIR=/tmp/qpass
EXPOSE 3000
# Al arrancar: migraciones, demostración si la base está vacía y servidor. Render informa su dirección en RENDER_EXTERNAL_URL.
CMD ["sh", "-c", "export APP_URL=\"${APP_URL:-$RENDER_EXTERNAL_URL}\" CLIENT_URL=\"${CLIENT_URL:-$RENDER_EXTERNAL_URL}\"; node scripts/setup-db.mjs && exec node apps/api/dist/src/main.js"]
