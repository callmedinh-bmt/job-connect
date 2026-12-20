# Chọn node:24-slim thay cho distroless vì container web cần shell (/bin/sh)
# để chạy docker/entrypoint-web.sh (chạy `tsx scripts/migrate.ts` trước khi
# khởi động `node server.js`).

FROM node:24-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@11 --activate

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Cài tối thiểu tsx + drizzle-orm + pg vào /opt/migrator để `tsx scripts/migrate.ts`
# chạy độc lập với phần dependency đã được Next.js standalone trace.
FROM base AS migrator
WORKDIR /opt/migrator
# Không dùng `pnpm init` (nó ghi packageManager phiên bản mới nhất làm corepack tải pnpm khác) và cho phép build script của esbuild.
COPY pnpm-workspace.yaml ./
RUN printf '{"name":"migrator","private":true}' > package.json && pnpm add tsx@4.23.16 drizzle-orm@0.45.4 pg@8.23.1

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV SKIP_ENV_VALIDATION=true
ENV NODE_ENV=production
RUN pnpm build

FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV PATH="/opt/migrator/node_modules/.bin:$PATH"
ENV MIGRATOR_NODE_PATH="/opt/migrator/node_modules"

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs --create-home nextjs

COPY --from=migrator /opt/migrator /opt/migrator
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/drizzle ./drizzle
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts
COPY --from=builder --chown=nextjs:nodejs /app/docker/entrypoint-web.sh ./docker/entrypoint-web.sh

RUN chmod +x /app/docker/entrypoint-web.sh \
    && mkdir -p /app/storage \
    && chown -R nextjs:nodejs /app/storage

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["/app/docker/entrypoint-web.sh"]
