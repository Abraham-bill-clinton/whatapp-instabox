#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/ec2-user/whatsapp-automation"
APP_DOMAIN="${APP_DOMAIN:-evo-whatsapp.xylozentech.com}"
NGINX_CONF="/etc/nginx/conf.d/${APP_DOMAIN}.conf"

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

echo "=== 4. Creating / Updating Production .env ==="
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
APP_DOMAIN=${APP_DOMAIN}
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
  if ! grep -q "^APP_DOMAIN=" .env; then
    echo "APP_DOMAIN=${APP_DOMAIN}" >> .env
  else
    sed -i "s/^APP_DOMAIN=.*/APP_DOMAIN=${APP_DOMAIN}/" .env
  fi
  echo "Updated APP_DOMAIN=${APP_DOMAIN} in existing .env."
fi

echo "=== 5. Writing Nginx Config for ${APP_DOMAIN} (Dashboard + API + /n8n/) ==="
sudo tee "$NGINX_CONF" >/dev/null <<EOF
server {
    listen 80;
    server_name ${APP_DOMAIN};
    client_max_body_size 50m;

    location /n8n/ {
        proxy_pass http://127.0.0.1:5678/n8n/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

sudo nginx -t && sudo systemctl reload nginx

if command -v certbot >/dev/null 2>&1; then
  echo "=== 6. Requesting / Renewing SSL Certificate via Certbot ==="
  sudo certbot --nginx -d "${APP_DOMAIN}" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
    echo "WARNING: Certbot failed (ensure DNS A record for ${APP_DOMAIN} points to this EC2 IP, then re-run certbot --nginx -d ${APP_DOMAIN})."
fi

echo "=== Setup Complete ==="
