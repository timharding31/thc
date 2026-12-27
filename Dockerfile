FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install --global pnpm@10.34.10
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/ui/package.json packages/ui/
COPY packages/gen-ui/package.json packages/gen-ui/
COPY apps/api/package.json apps/api/
COPY apps/runner/package.json apps/runner/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @thc/web build
ENV NODE_ENV=production THC_HOST=0.0.0.0 THC_DB=/data/thc.db
USER 1000:1000
WORKDIR /app/apps/api
EXPOSE 4101
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch('http://127.0.0.1:4101/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "src/index.ts"]
