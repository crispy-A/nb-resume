# syntax=docker/dockerfile:1

# ---------- 依赖 ----------
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts：better-sqlite3 自带各平台的预编译二进制，本不需要编译；但只要包目录里有
# binding.gyp，npm（>= 11）就会替它合成一条 `node-gyp rebuild`，而 slim 镜像没有 Python 和
# 编译工具链，必然失败。本项目的依赖里没有需要安装脚本才能工作的包
# （esbuild 的平台二进制通过 optionalDependencies 提供）。
RUN npm ci --ignore-scripts

# ---------- 构建 ----------
FROM deps AS builder
COPY . .
# 构建期不碰数据库（instrumentation 在 build 阶段会跳过迁移），ADMIN_PASSWORD 是运行时才读的
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---------- 运行 ----------
FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/app/data/resumes.db

# 非 root 运行；用普通用户的 uid（--system 会因为 1001 超出 SYS_UID_MAX 而告警）
RUN groupadd --gid 1001 nodejs && useradd --uid 1001 --gid nodejs --no-create-home nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# 启动时自动迁移需要迁移文件；数据目录挂在卷上
COPY --from=builder /app/db/migrations ./db/migrations
RUN mkdir -p /app/data && chown nextjs:nodejs /app/data
# better-sqlite3 带齐了所有平台的预编译二进制，运行镜像只留 Linux 的
RUN find node_modules/better-sqlite3/prebuilds -type f ! -name 'linux-*' -delete

USER nextjs
EXPOSE 3000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.js"]
