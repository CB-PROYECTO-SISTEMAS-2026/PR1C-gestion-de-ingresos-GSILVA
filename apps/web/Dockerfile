# syntax=docker/dockerfile:1
# Web de QPass (React + Vite) servida por Nginx. Contexto de construcción: la raíz del repositorio.

# 1) build: genera los archivos estáticos
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# --ignore-scripts: la web no necesita el cliente de Prisma
RUN npm ci --ignore-scripts -w @gestion/web --no-audit --no-fund
COPY apps/web apps/web
ENV VITE_API_URL=/api
RUN npm run build -w @gestion/web

# 2) produccion: Nginx entrega la web y reenvía /api a la API
FROM nginx:1.29-alpine AS produccion
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=6 CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
