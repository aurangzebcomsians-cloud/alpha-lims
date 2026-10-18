#!/usr/bin/env bash
# Runs ON the server (called by push-to-server.sh): installs Docker, opens the firewall, starts Alpha behind Caddy (HTTPS).
set -euo pipefail
cd /opt/alpha
if [ -f .env.new ]; then if [ -f .env ]; then rm .env.new; else mv .env.new .env; fi; fi   # never overwrite existing secrets on re-deploys
chmod 600 .env
export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null 2>&1; then curl -fsSL https://get.docker.com | sh; fi
if command -v ufw >/dev/null 2>&1; then ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw --force enable >/dev/null || true; fi
docker compose up -d --build
sleep 8
docker compose ps
docker compose logs --tail 15 app
