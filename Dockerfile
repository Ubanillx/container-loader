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
RUN mkdir -p node_modules/.bin \
    && ln -s ../@openai/codex/bin/codex.js node_modules/.bin/codex \
    && set -- node_modules/@openai/codex-linux-*/vendor/*/codex-resources/bwrap \
    && test "$#" -eq 1 && test -x "$1" \
    && ln -s "../${1#node_modules/}" node_modules/.bin/bwrap

FROM base AS office-tools
RUN --mount=type=cache,id=container-loader-apt,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,id=container-loader-apt-lists,target=/var/lib/apt/lists,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv git curl jq ripgrep file zip unzip \
    poppler-utils pandoc libreoffice-writer libreoffice-calc libreoffice-impress \
    tesseract-ocr tesseract-ocr-eng tesseract-ocr-chi-sim fontconfig fonts-dejavu-core fonts-noto-cjk
COPY deploy/office-requirements.txt deploy/office-tools.md /usr/local/lib/container-loader/
RUN --mount=type=cache,id=container-loader-pip,target=/root/.cache/pip \
    python3 -m venv /opt/office \
    && /opt/office/bin/python -m pip install -r /usr/local/lib/container-loader/office-requirements.txt \
    && /opt/office/bin/python -m pip check \
    && chmod -R a-w /opt/office \
    && printf '%s\n' 'export PATH="/opt/office/bin:/opt/codex-tools/node_modules/.bin:$PATH"' > /etc/profile.d/container-loader-office.sh
COPY --chmod=755 deploy/image-info.py /usr/local/bin/container-loader-image-info
ENV PATH="/opt/office/bin:${PATH}" CONTAINER_LOADER_OFFICE_TOOLS=1

FROM office-tools AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOME=/home/node HOSTNAME=0.0.0.0 PORT=3000 HISTORY_DB_PATH=/data/container-loader.db UPLOAD_DIR=/data/uploads CODEX_WORKSPACE_ROOT=/data/workspaces CODEX_HOME=/home/node/.codex NODE_PATH=/opt/codex-tools/node_modules
ENV PATH="/opt/office/bin:/opt/codex-tools/node_modules/.bin:${PATH}"
COPY --link --from=build --chown=1000:1000 /app/.next/standalone ./
COPY --link --from=build --chown=1000:1000 /app/.next/static ./.next/static
COPY --link --from=build --chown=1000:1000 /app/public ./public
COPY --link --from=codex-tools --chown=1000:1000 /opt/codex-tools /opt/codex-tools
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/container-loader-entrypoint
COPY deploy/healthcheck.mjs /usr/local/lib/container-loader/healthcheck.mjs
RUN mkdir -p /data /data/uploads /data/workspaces /home/node/.codex \
    && chown -R node:node /data /home/node/.codex \
    && chmod 700 /data /data/uploads /data/workspaces /home/node/.codex
USER node
EXPOSE 3000
VOLUME ["/data", "/home/node/.codex"]
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 CMD ["node", "/usr/local/lib/container-loader/healthcheck.mjs"]
ENTRYPOINT ["/usr/local/bin/container-loader-entrypoint"]

FROM runtime AS runtime-test
COPY deploy/tests/test_office_runtime.py /tmp/test_office_runtime.py
RUN python /tmp/test_office_runtime.py

FROM runtime AS release
