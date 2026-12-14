# Obrazy Memora (D-99). Jeden plik, trzy cele:
#   api      – API i worker (ten sam kod; worker: polecenie node dist/worker.js)
#   migrate  – dbmate z migracjami (jednorazowe zadanie przed startem API)
#   web      – front (statyczny build) z serwerem Node: nagłówki bezpieczeństwa, kompresja, /api → API

ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS deps
ENV PNPM_HOME=/pnpm CI=true
RUN corepack enable
WORKDIR /src
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc .pnpmfile.cjs ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/filters/package.json packages/filters/
COPY packages/notes/package.json packages/notes/
COPY packages/scheduling/package.json packages/scheduling/
# Bez cache mount (działa też z klasycznym builderem, bez BuildKit).
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm run build:packages \
 && pnpm --filter @memora/api run build \
 && pnpm --config.inject-workspace-packages=true --filter @memora/api deploy --prod /out/api

FROM deps AS build-web
COPY . .
RUN pnpm run build:packages \
 && pnpm --filter @memora/web run build \
 && node apps/web/scripts/precompress.mjs apps/web/dist/web/browser

# --- API / worker -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS api
ENV NODE_ENV=production PORT=3000
WORKDIR /app
# Tylko to, czego potrzeba w runtime (bez src, testów i konfiguracji TypeScript).
COPY --from=build --chown=node:node /out/api/package.json /out/api/openapi.json ./
COPY --from=build --chown=node:node /out/api/node_modules ./node_modules
COPY --from=build --chown=node:node /out/api/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]

# --- migracje ---------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS migrate
# Ta sama wersja co w pnpm-lock.yaml (root devDependencies).
ARG DBMATE_VERSION=2.39.0
RUN npm install --global --no-fund --no-audit dbmate@${DBMATE_VERSION}
WORKDIR /app
COPY db/*.sql /app/db/
USER node
ENTRYPOINT ["dbmate", "--migrations-dir", "/app/db", "--no-dump-schema", "--wait"]
CMD ["up"]

# --- web --------------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS web
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build-web --chown=node:node /src/apps/web/dist/web/browser ./browser
COPY --chown=node:node apps/web/server.mjs apps/web/security-headers.mts ./
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
