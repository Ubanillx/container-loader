# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS base
RUN --mount=type=cache,id=container-loader-apt,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,id=container-loader-apt-lists,target=/var/lib/apt/lists,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean \
    && echo 'Binary::apt::APT::Keep-Downloaded-Packages "true";' > /etc/apt/apt.conf.d/keep-cache \
    && apt-get update && apt-get install -y --no-install-recommends bash ca-certificates

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=container-loader-npm,target=/root/.npm \
    npm ci --prefer-offline --ignore-scripts --no-audit --no-fund

FROM deps AS build
COPY . .
RUN NEXT_TELEMETRY_DISABLED=1 npm run build \
    && find .next/standalone -maxdepth 1 -type f -name '.env*' -delete

FROM deps AS test
RUN --mount=type=cache,id=container-loader-apt,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,id=container-loader-apt-lists,target=/var/lib/apt/lists,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends python3 util-linux rsync
COPY . .
RUN npm run typecheck \
    && npm test \
    && node --test deploy/tests/healthcheck.test.mjs deploy/tests/import-codex-config.test.mjs \
    && python3 deploy/tests/test_deployment.py -v \
    && python3 deploy/tests/test_magpie_gateway.py -v \
    && python3 deploy/tests/test_cleanup.py -v

FROM base AS codex-tools
WORKDIR /opt/codex-tools
COPY --from=deps /app/node_modules/@openai ./node_modules/@openai
COPY --from=deps /app/node_modules/smol-toml ./node_modules/smol-toml
RUN mkdir -p node_modules/.bin && ln -s ../@openai/codex/bin/codex.js node_modules/.bin/codex

FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOME=/home/node HOSTNAME=0.0.0.0 PORT=3000 HISTORY_DB_PATH=/data/container-loader.db UPLOAD_DIR=/data/uploads CODEX_HOME=/home/node/.codex NODE_PATH=/opt/codex-tools/node_modules
ENV PATH=/opt/codex-tools/node_modules/.bin:$PATH
COPY --link --from=build --chown=1000:1000 /app/.next/standalone ./
COPY --link --from=build --chown=1000:1000 /app/.next/static ./.next/static
COPY --link --from=build --chown=1000:1000 /app/public ./public
COPY --link --from=codex-tools --chown=1000:1000 /opt/codex-tools /opt/codex-tools
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/container-loader-entrypoint
COPY deploy/healthcheck.mjs /usr/local/lib/container-loader/healthcheck.mjs
RUN mkdir -p /data /data/uploads /home/node/.codex \
    && chown -R node:node /data /home/node/.codex \
    && chmod 700 /data /data/uploads /home/node/.codex
USER node
EXPOSE 3000
VOLUME ["/data", "/home/node/.codex"]
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 CMD ["node", "/usr/local/lib/container-loader/healthcheck.mjs"]
ENTRYPOINT ["/usr/local/bin/container-loader-entrypoint"]

FROM runtime AS release
