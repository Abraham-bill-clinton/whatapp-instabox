export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://automation:change_me_strong_password@localhost:5432/app',
  evolutionDatabaseUrl:
    process.env.EVOLUTION_DATABASE_URL ??
    (process.env.DATABASE_URL ?? 'postgresql://automation:change_me_strong_password@localhost:5432/app').replace(
      /\/app(\?.*)?$/,
      '/evolution$1',
    ),
  n8nDatabaseUrl:
    process.env.N8N_DATABASE_URL ??
    (process.env.DATABASE_URL ?? 'postgresql://automation:change_me_strong_password@localhost:5432/app').replace(
      /\/app(\?.*)?$/,
      '/n8n$1',
    ),
  backupDir: process.env.BACKUP_DIR ?? './backups',
  evolutionApiUrl:
    (process.env.EVOLUTION_API_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
  evolutionApiKey: process.env.EVOLUTION_API_KEY ?? 'change_me_evolution_api_key',
  evolutionInstance: process.env.EVOLUTION_INSTANCE ?? 'company_wa',
  n8nWebhookBaseUrl:
    (process.env.N8N_WEBHOOK_BASE_URL ?? 'http://localhost:5678/webhook').replace(/\/$/, ''),
  adminToken: process.env.API_ADMIN_TOKEN ?? '',
  jwtSecret: process.env.JWT_SECRET ?? 'change_me_jwt_secret_key_32_chars',
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@example.com',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'admin1234',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  timezone: process.env.TZ ?? 'Asia/Kolkata',
};
