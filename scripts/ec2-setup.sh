#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/ec2-user/whatsapp-automation"
NGINX_ADMIN_CONF="/etc/nginx/conf.d/whatsapp-admin.xylozentech.com.conf"

echo "=== 1. Checking Disk & Memory ==="
df -h /
free -h

echo "=== 2. Stopping Legacy whatsapp_* Containers (if running) ==="
for c in whatsapp_n8n whatsapp_frontend whatsapp_backend whatsapp_postgres; do
  if docker ps -a --format '{{.Names}}' | grep -qx "$c"; then
    echo "Stopping legacy container: $c"
    docker rm -f "$c" || true
  fi
done

echo "=== 3. Preparing App Directory ==="
mkdir -p "$APP_DIR/backups"
cd "$APP_DIR"

echo "=== 4. Creating Production .env (if missing) ==="
if [ ! -f .env ]; then
  PG_PASS=$(openssl rand -hex 16)
  EVO_KEY=$(openssl rand -hex 24)
  N8N_KEY=$(openssl rand -hex 24)
  JWT_SEC=$(openssl rand -hex 32)
  API_TOK=$(openssl rand -hex 24)
  ADMIN_PASS=$(openssl rand -base64 12 | tr -d '=+/')

  cat > .env <<EOF
POSTGRES_USER=automation
POSTGRES_PASSWORD=${PG_PASS}
EVOLUTION_API_KEY=${EVO_KEY}
EVOLUTION_INSTANCE=company_wa
N8N_ENCRYPTION_KEY=${N8N_KEY}
N8N_DOMAIN=whatsapp.xylozentech.com
N8N_PORT=5678
DASHBOARD_PORT=3000
JWT_SECRET=${JWT_SEC}
API_ADMIN_TOKEN=${API_TOK}
ADMIN_EMAIL=admin@xylozentech.com
ADMIN_PASSWORD=${ADMIN_PASS}
COOKIE_SECURE=true
TZ=Asia/Kolkata
EOF
  chmod 600 .env
  echo "Generated $APP_DIR/.env with ADMIN_EMAIL=admin@xylozentech.com and ADMIN_PASSWORD=${ADMIN_PASS}"
else
  echo ".env already exists; leaving untouched."
fi

echo "=== 5. Ensuring Nginx Allows 50MB Media Uploads ==="
if [ -f "$NGINX_ADMIN_CONF" ]; then
  if ! grep -q "client_max_body_size" "$NGINX_ADMIN_CONF"; then
    sudo sed -i '/server_name whatsapp-admin.xylozentech.com;/a \    client_max_body_size 50m;' "$NGINX_ADMIN_CONF"
    sudo nginx -t && sudo systemctl reload nginx
    echo "Updated $NGINX_ADMIN_CONF with client_max_body_size 50m;"
  else
    echo "client_max_body_size already set in $NGINX_ADMIN_CONF"
  fi
fi

echo "=== Setup Complete ==="
echo "Next: Add GitHub Secrets (EC2_HOST, EC2_USER=ec2-user, EC2_SSH_KEY) and push to main."
