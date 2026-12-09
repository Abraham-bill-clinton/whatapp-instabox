# WhatsApp Automation Platform (Docker + n8n + Evolution API + Backend API)

Self-hosted WhatsApp automation stack supporting:
1. **AI Auto-Replies** (context-aware replies with per-sender cooldowns & conversation memory)
2. **Time-Based Company Statuses** (automated WhatsApp Status/Story updates on company schedules)
3. **Group Information Sharing** (rate-limited scheduled or instant broadcasts to selected WhatsApp groups)

*(The Vite + React + TypeScript + Tailwind dashboard will be added in a subsequent step.)*

## Quick Start

1. **Create `.env` from `.env.example`**:
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `POSTGRES_PASSWORD`, `EVOLUTION_API_KEY`, `N8N_ENCRYPTION_KEY`, `N8N_BASIC_AUTH_PASSWORD`, and `OPENAI_API_KEY`.

2. **Start the Docker stack**:
   ```powershell
   docker compose up -d --build
   ```

3. **Pair WhatsApp**:
   Call `POST http://localhost:4000/api/whatsapp/connect` to initialize the Evolution API instance and retrieve the pairing QR code (base64). Check connection status via `GET http://localhost:4000/api/whatsapp/status`.

4. **Configure n8n Workflows**:
   - Open n8n at `http://localhost:5678`.
   - Create a **PostgreSQL** credential named `App PostgreSQL` pointing to host `postgres`, port `5432`, database `app`.
   - Import the 3 workflow JSONs from `n8n/workflows/` and activate them:
     - `01-ai-auto-reply.json`
     - `02-company-status-scheduler.json`
     - `03-group-broadcaster.json`
