import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
});

export const evolutionPool = new Pool({
  connectionString: config.evolutionDatabaseUrl,
});

export const n8nPool = new Pool({
  connectionString: config.n8nDatabaseUrl,
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function queryEvolution<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return evolutionPool.query<T>(text, params);
}

export async function queryN8n<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return n8nPool.query<T>(text, params);
}

export async function logActivity(params: {
  ownerJid?: string | null;
  eventType: 'ai_reply' | 'status_post' | 'group_share' | 'enquiry' | 'system' | 'error';
  recipient?: string | null;
  payloadSummary: string;
  status?: 'success' | 'failed' | 'skipped';
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await pool.query(
    `INSERT INTO activity_logs (owner_jid, event_type, recipient, payload_summary, status, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.ownerJid ?? null,
      params.eventType,
      params.recipient ?? null,
      params.payloadSummary,
      params.status ?? 'success',
      JSON.stringify(params.metadata ?? {}),
    ],
  );
}
