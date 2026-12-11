# Stage 1: Build core & Svelte 5 static app with Bun
FROM oven/bun:latest AS builder
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/core/package.json ./packages/core/
COPY apps/web/package.json ./apps/web/

RUN bun install --frozen-lockfile

COPY . .

RUN bun run build:core && BASE_PATH="" bun run build:web

# Stage 2: Serve static output with Nginx
FROM nginx:alpine AS runner
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/build /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
