FROM oven/bun:1-slim AS deps
WORKDIR /app
COPY ai-service/package.json ai-service/bun.lock ./
RUN bun install --frozen-lockfile --production

FROM deps AS models
ARG INCLUDE_TINYASR=1
COPY ai-service/scripts/fetch-tinyasr.ts ./scripts/fetch-tinyasr.ts
RUN mkdir -p /app/models/tinyasr && \
    if [ "$INCLUDE_TINYASR" = "1" ]; then bun scripts/fetch-tinyasr.ts --dir /app/models/tinyasr; fi

FROM oven/bun:1-slim AS runtime
RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg ca-certificates && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001

COPY --from=deps --chown=bun:bun /app/node_modules ./node_modules
COPY --from=models --chown=bun:bun /app/models ./models
COPY --chown=bun:bun ai-service/package.json ai-service/tsconfig.json ./
COPY --chown=bun:bun ai-service/src ./src

USER bun
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:3001/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["bun", "src/index.ts"]
