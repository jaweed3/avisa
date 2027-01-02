FROM oven/bun:1-slim AS builder
WORKDIR /app
COPY frontend/package.json frontend/bun.lock ./
RUN bun install --frozen-lockfile
COPY frontend/ ./

ARG VITE_APP_ENV=prod
ARG VITE_USE_MOCK=false
ARG VITE_API_BASE_URL=https://api-avisa.utc.web.id
ENV VITE_APP_ENV=${VITE_APP_ENV} \
    VITE_USE_MOCK=${VITE_USE_MOCK} \
    VITE_API_BASE_URL=${VITE_API_BASE_URL}

RUN bun run build

FROM oven/bun:1-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder --chown=bun:bun /app/dist ./dist
COPY --chown=bun:bun deploy/serve-frontend.ts ./serve-frontend.ts

USER bun
EXPOSE 3102

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:3102/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["bun", "serve-frontend.ts", "--dir", "/app/dist", "--host", "0.0.0.0", "--port", "3102"]
