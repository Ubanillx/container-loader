#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
mkdir -p /data /data/uploads /home/node/.codex
chmod 700 /data /data/uploads /home/node/.codex
exec node /app/server.js
