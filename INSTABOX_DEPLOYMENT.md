# WhatsApp Automation on InstaBox (`message-instabox.xylozentech.com`)

## 1. One-Time `.env` Setup on `work-machine`

`.env` is **never** committed to GitHub. Create it directly on `work-machine`:

```powershell
npx instabox@latest ssh work-machine
```

Inside SSH:
```bash
mkdir -p ~/apps/whatsapp-automation
nano ~/apps/whatsapp-automation/.env
```

Include all required values from `.env.example`, plus:
```env
APP_DOMAIN=message-instabox.xylozentech.com
COOKIE_SECURE=true
DASHBOARD_PORT=3000
N8N_PORT=5678
```

---

## 2. GitHub Secret (`INSTABOX_API_KEY`)

1. Create an API key (or reuse your existing one):
   ```powershell
   npx instabox@latest keys create --name whatapp-ci
   ```
2. Add it at:
   `https://github.com/Abraham-bill-clinton/whatapp-instabox/settings/secrets/actions`
   - **Name:** `INSTABOX_API_KEY`
   - **Value:** `<your ibk_... key>`
3. Trigger **Actions → Deploy WhatsApp Automation to InstaBox → Run workflow** (or push to `main`).

---

## 3. Publish Both Ports (if not already published by CI)

```powershell
npx instabox@latest port publish work-machine 3000 --name "WhatsApp Dashboard"
npx instabox@latest port publish work-machine 5678 --name "n8n"
```

---

## 4. Map `message-instabox.xylozentech.com` via Cloudflare Worker

1. Cloudflare Dashboard → **Workers & Pages → + Create application → Start with Hello World!**
2. Name it **`message-instabox-proxy`** → **Deploy**.
3. Click **Edit code**, paste `cloudflare-worker/worker.js`, and click **Deploy**.
4. Go to **Settings → Domains & Routes → + Add → Custom domain**, enter **`message-instabox.xylozentech.com`**, and click **Add domain**.

Routes:
- `https://message-instabox.xylozentech.com` → Dashboard & `/api/*` (port `3000`)
- `https://message-instabox.xylozentech.com/n8n/` → n8n UI & webhooks (port `5678`)

---

## 5. Useful Server Commands

```bash
cd ~/apps/whatsapp-automation
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f api dashboard n8n evolution-api
df -h /
```
