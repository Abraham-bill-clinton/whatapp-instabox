#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="docker-compose.prod.yml"
DASHBOARD_PORT="${DASHBOARD_PORT:-3000}"
N8N_PORT="${N8N_PORT:-5678}"

echo "==> Deploying WhatsApp Automation stack from $APP_DIR"
cd "$APP_DIR"

if [ ! -f .env ]; then
  echo "ERROR: $APP_DIR/.env is missing!"
  echo "Create it first from .env.example on work-machine before deploying."
  exit 1
fi

mkdir -p backups

# Stop legacy tarot/test processes occupying port 3000 if still present
if command -v pm2 >/dev/null 2>&1 && pm2 describe tarot >/dev/null 2>&1; then
  echo "==> Removing legacy pm2 process: tarot"
  pm2 delete tarot || true
  pm2 save || true
fi
if pgrep -f "http.server ${DASHBOARD_PORT}" >/dev/null 2>&1; then
  echo "==> Stopping legacy Python HTTP server on port ${DASHBOARD_PORT}"
  pkill -f "http.server ${DASHBOARD_PORT}" || true
  sleep 1
fi

# Build sequentially and prune build cache between images to fit InstaBox 16 GB disk
echo "==> Building api image"
docker compose -f "$COMPOSE_FILE" build api
docker builder prune -af || true

echo "==> Building dashboard image"
docker compose -f "$COMPOSE_FILE" build dashboard
docker builder prune -af || true

echo "==> Starting Docker Compose stack"
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans
docker image prune -f || true

echo "==> Current disk usage"
df -h /

echo "==> Waiting for Dashboard, API, and n8n health checks..."
for i in $(seq 1 30); do
  DASH_OK=0
  API_OK=0
  N8N_OK=0

  curl -fsS "http://127.0.0.1:${DASHBOARD_PORT}/" >/dev/null 2>&1 && DASH_OK=1 || true
  docker exec wa_api node -e "fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1 && API_OK=1 || true
  curl -fsS "http://127.0.0.1:${N8N_PORT}/n8n/healthz" >/dev/null 2>&1 && N8N_OK=1 || true

  if [ "$DASH_OK" -eq 1 ] && [ "$API_OK" -eq 1 ] && [ "$N8N_OK" -eq 1 ]; then
    echo "==> All health checks passed!"
    docker compose -f "$COMPOSE_FILE" ps
    exit 0
  fi

  echo "Waiting ($i/30)... dashboard=$DASH_OK api=$API_OK n8n=$N8N_OK"
  sleep 4
done

echo "ERROR: Health check timed out"
docker compose -f "$COMPOSE_FILE" ps
docker compose -f "$COMPOSE_FILE" logs --tail 50 api dashboard n8n || true
exit 1
