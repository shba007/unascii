# Stage 1: Build core & Svelte 5 static app (Node.js runs vp build because TS 7 SyncRpcChannel needs Node stdout._handle.fd on POSIX)
FROM node:24-slim AS builder
COPY --from=oven/bun:latest /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/core/package.json ./packages/core/
COPY apps/web/package.json ./apps/web/

RUN bun install --frozen-lockfile

COPY . .

RUN bun run build:core && cd apps/web && BASE_PATH="" ../../node_modules/.bin/vp build

# Stage 2: Serve static output with Nginx
FROM nginx:alpine AS runner
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/build /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
