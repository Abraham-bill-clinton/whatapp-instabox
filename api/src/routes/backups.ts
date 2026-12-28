import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { config } from '../config.js';
import { logActivity, pool, query, queryN8n } from '../db.js';

const VALID_FILENAME_RE = /^backup-[a-zA-Z0-9_-]+\.json$/;
const MAX_RETENTION = 14;

type BackupCounts = {
  status_schedules: number;
  whatsapp_groups: number;
  group_broadcasts: number;
  conversation_memory: number;
  activity_logs: number;
  enquiry_leads?: number;
  enquiry_templates?: number;
  personal_callback_queue?: number;
  n8n_workflows: number;
};

type BackupPayload = {
  version: number;
  created_at: string;
  counts: BackupCounts;
  data: {
    ai_settings: Record<string, unknown> | null;
    status_schedules: Record<string, unknown>[];
    whatsapp_groups: Record<string, unknown>[];
    group_broadcasts: Record<string, unknown>[];
    conversation_memory: Record<string, unknown>[];
    activity_logs: Record<string, unknown>[];
    enquiry_settings?: Record<string, unknown> | null;
    enquiry_templates?: Record<string, unknown>[];
    enquiry_leads?: Record<string, unknown>[];
    personal_callback_queue?: Record<string, unknown>[];
    n8n_workflows: Record<string, unknown>[];
  };
};

async function ensureBackupDir(): Promise<string> {
  const dir = path.resolve(config.backupDir);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

function resolveSafeBackupPath(dir: string, filename: string): string | null {
  if (!VALID_FILENAME_RE.test(filename)) return null;
  return path.join(dir, filename);
}

export async function createBackupSnapshot(): Promise<{
  filename: string;
  size_bytes: number;
  created_at: string;
  counts: BackupCounts;
}> {
  const dir = await ensureBackupDir();
  const [
    aiRes,
    statusRes,
    groupRes,
    broadcastRes,
    memRes,
    logRes,
    enqSettingsRes,
    enqTplRes,
    enqLeadRes,
    queueRes,
    n8nRes,
  ] = await Promise.all([
    query('SELECT * FROM ai_settings WHERE id = 1'),
    query('SELECT * FROM status_schedules ORDER BY id ASC'),
    query('SELECT * FROM whatsapp_groups ORDER BY id ASC'),
    query('SELECT * FROM group_broadcasts ORDER BY id ASC'),
    query('SELECT * FROM conversation_memory ORDER BY id DESC LIMIT 2000'),
    query('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 2000'),
    query('SELECT * FROM enquiry_settings WHERE id = 1'),
    query('SELECT * FROM enquiry_templates ORDER BY id ASC'),
    query('SELECT * FROM enquiry_leads ORDER BY id DESC LIMIT 2000'),
    query('SELECT * FROM personal_callback_queue ORDER BY id DESC LIMIT 1000'),
    queryN8n('SELECT id, name, active, nodes, connections, settings FROM workflow_entity ORDER BY name ASC'),
  ]);

  const counts: BackupCounts = {
    status_schedules: statusRes.rows.length,
    whatsapp_groups: groupRes.rows.length,
    group_broadcasts: broadcastRes.rows.length,
    conversation_memory: memRes.rows.length,
    activity_logs: logRes.rows.length,
    enquiry_leads: enqLeadRes.rows.length,
    enquiry_templates: enqTplRes.rows.length,
    personal_callback_queue: queueRes.rows.length,
    n8n_workflows: n8nRes.rows.length,
  };

  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
  const filename = `backup-${stamp}.json`;

  const payload: BackupPayload = {
    version: 2,
    created_at: now.toISOString(),
    counts,
    data: {
      ai_settings: aiRes.rows[0] ?? null,
      status_schedules: statusRes.rows,
      whatsapp_groups: groupRes.rows,
      group_broadcasts: broadcastRes.rows,
      conversation_memory: memRes.rows,
      activity_logs: logRes.rows,
      enquiry_settings: enqSettingsRes.rows[0] ?? null,
      enquiry_templates: enqTplRes.rows,
      enquiry_leads: enqLeadRes.rows,
      personal_callback_queue: queueRes.rows,
      n8n_workflows: n8nRes.rows,
    },
  };

  const fullPath = path.join(dir, filename);
  const content = JSON.stringify(payload, null, 2);
  await fs.writeFile(fullPath, content, 'utf8');
  const stat = await fs.stat(fullPath);

  // Prune older backups beyond MAX_RETENTION
  const files = (await fs.readdir(dir))
    .filter((f) => VALID_FILENAME_RE.test(f))
    .sort()
    .reverse();
  for (const oldFile of files.slice(MAX_RETENTION)) {
    await fs.unlink(path.join(dir, oldFile)).catch(() => {});
  }

  return {
    filename,
    size_bytes: stat.size,
    created_at: now.toISOString(),
    counts,
  };
}

export function scheduleDailyBackups(): void {
  // Create an initial backup on startup if none exist
  ensureBackupDir()
    .then(async (dir) => {
      const files = (await fs.readdir(dir)).filter((f) => VALID_FILENAME_RE.test(f));
      if (files.length === 0) {
        await createBackupSnapshot();
      }
    })
    .catch((err) => {
      console.error('Initial backup check failed:', err);
    });

  // Run automated backup every 24 hours
  setInterval(() => {
    void createBackupSnapshot().catch((err) => {
      console.error('Scheduled daily backup failed:', err);
    });
  }, 1000 * 60 * 60 * 24);
}

export const backupsRouter = Router();

backupsRouter.get('/', async (_req, res) => {
  try {
    const dir = await ensureBackupDir();
    const files = (await fs.readdir(dir))
      .filter((f) => VALID_FILENAME_RE.test(f))
      .sort()
      .reverse();

    const list = await Promise.all(
      files.map(async (filename) => {
        const fullPath = path.join(dir, filename);
        const stat = await fs.stat(fullPath);
        let counts: BackupCounts | null = null;
        let createdAt = stat.mtime.toISOString();
        try {
          const parsed = JSON.parse(await fs.readFile(fullPath, 'utf8')) as Partial<BackupPayload>;
          counts = parsed.counts ?? null;
          if (parsed.created_at) createdAt = parsed.created_at;
        } catch {
          // Ignore malformed metadata
        }
        return {
          filename,
          size_bytes: stat.size,
          created_at: createdAt,
          counts,
        };
      }),
    );

    res.json(list);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to list backups',
    });
  }
});

backupsRouter.post('/', async (_req, res) => {
  try {
    const created = await createBackupSnapshot();
    await logActivity({
      eventType: 'system',
      payloadSummary: `Created backup snapshot: ${created.filename}`,
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to create backup',
    });
  }
});

backupsRouter.get('/:filename/download', async (req, res) => {
  const dir = await ensureBackupDir();
  const fullPath = resolveSafeBackupPath(dir, String(req.params.filename ?? ''));
  if (!fullPath) {
    res.status(400).json({ error: 'Invalid backup filename' });
    return;
  }

  try {
    await fs.access(fullPath);
    res.download(fullPath);
  } catch {
    res.status(404).json({ error: 'Backup not found' });
  }
});

backupsRouter.post('/:filename/restore', async (req, res) => {
  const dir = await ensureBackupDir();
  const fullPath = resolveSafeBackupPath(dir, String(req.params.filename ?? ''));
  if (!fullPath) {
    res.status(400).json({ error: 'Invalid backup filename' });
    return;
  }

  let payload: BackupPayload;
  try {
    payload = JSON.parse(await fs.readFile(fullPath, 'utf8')) as BackupPayload;
  } catch {
    res.status(404).json({ error: 'Backup file not found or unreadable' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (payload.data.ai_settings) {
      const ai = payload.data.ai_settings;
      await client.query(
        `UPDATE ai_settings
         SET enabled = COALESCE($1, enabled),
             system_prompt = COALESCE($2, system_prompt),
             knowledge_base = COALESCE($3, knowledge_base),
             ai_provider = COALESCE($4, ai_provider),
             model_name = COALESCE($5, model_name),
             reply_in_groups = COALESCE($6, reply_in_groups),
             cooldown_seconds = COALESCE($7, cooldown_seconds),
             updated_at = NOW()
         WHERE id = 1`,
        [
          ai.enabled,
          ai.system_prompt,
          ai.knowledge_base,
          ai.ai_provider,
          ai.model_name,
          ai.reply_in_groups,
          ai.cooldown_seconds,
        ],
      );
    }

    await client.query('TRUNCATE TABLE status_schedules RESTART IDENTITY');
    for (const s of payload.data.status_schedules) {
      await client.query(
        `INSERT INTO status_schedules
           (title, content_type, message_text, media_url, bg_color, scheduled_time, scheduled_times, days_of_week, timezone, is_active, last_posted_at, last_slot_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          s.title,
          s.content_type ?? 'text',
          s.message_text,
          s.media_url ?? null,
          s.bg_color ?? '#0F766E',
          s.scheduled_time ?? '09:00:00',
          s.scheduled_times ?? ['09:00'],
          s.days_of_week ?? [1, 2, 3, 4, 5],
          s.timezone ?? 'Asia/Kolkata',
          s.is_active ?? true,
          s.last_posted_at ?? null,
          s.last_slot_key ?? null,
        ],
      );
    }

    await client.query('TRUNCATE TABLE whatsapp_groups RESTART IDENTITY');
    for (const g of payload.data.whatsapp_groups) {
      await client.query(
        `INSERT INTO whatsapp_groups
           (owner_jid, jid, name, subject_owner, participant_count, category, is_selected, synced_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, NOW()))`,
        [
          g.owner_jid ?? null,
          g.jid,
          g.name,
          g.subject_owner ?? null,
          g.participant_count ?? 0,
          g.category ?? 'general',
          g.is_selected ?? false,
          g.synced_at ?? null,
        ],
      );
    }

    await client.query('TRUNCATE TABLE group_broadcasts RESTART IDENTITY');
    for (const b of payload.data.group_broadcasts) {
      await client.query(
        `INSERT INTO group_broadcasts
           (owner_jid, title, message_text, media_type, media_url, target_group_jids, scheduled_times, days_of_week, timezone, is_active, next_run_at, last_run_at, status, last_slot_key)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          b.owner_jid ?? null,
          b.title,
          b.message_text,
          b.media_type ?? 'text',
          b.media_url ?? null,
          JSON.stringify(b.target_group_jids ?? []),
          b.scheduled_times ?? [],
          b.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
          b.timezone ?? 'Asia/Kolkata',
          b.is_active ?? true,
          b.next_run_at ?? null,
          b.last_run_at ?? null,
          b.status ?? 'draft',
          b.last_slot_key ?? null,
        ],
      );
    }

    if (payload.data.enquiry_settings) {
      const es = payload.data.enquiry_settings;
      await client.query(
        `UPDATE enquiry_settings
         SET mode = COALESCE($1, mode),
             owner_name = COALESCE($2, owner_name),
             owner_whatsapp = COALESCE($3, owner_whatsapp),
             consultation_fee = COALESCE($4, consultation_fee),
             tidycal_url = COALESCE($5, tidycal_url),
             google_sheets_webhook_url = COALESCE($6, google_sheets_webhook_url),
             reminder_enabled = COALESCE($7, reminder_enabled),
             doc_debounce_minutes = COALESCE($8, doc_debounce_minutes),
             sla_hours = COALESCE($9, sla_hours),
             updated_at = NOW()
         WHERE id = 1`,
        [
          es.mode,
          es.owner_name,
          es.owner_whatsapp,
          es.consultation_fee,
          es.tidycal_url,
          es.google_sheets_webhook_url,
          es.reminder_enabled,
          es.doc_debounce_minutes,
          es.sla_hours,
        ],
      );
    }

    if (Array.isArray(payload.data.enquiry_templates) && payload.data.enquiry_templates.length > 0) {
      await client.query('TRUNCATE TABLE enquiry_templates RESTART IDENTITY');
      for (const tpl of payload.data.enquiry_templates) {
        await client.query(
          `INSERT INTO enquiry_templates
             (template_key, title, trigger_description, message_text, is_active, is_system)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            tpl.template_key,
            tpl.title,
            tpl.trigger_description ?? '',
            tpl.message_text,
            tpl.is_active ?? true,
            tpl.is_system ?? false,
          ],
        );
      }
    }

    if (Array.isArray(payload.data.enquiry_leads)) {
      await client.query('TRUNCATE TABLE enquiry_leads RESTART IDENTITY');
      for (const lead of payload.data.enquiry_leads) {
        await client.query(
          `INSERT INTO enquiry_leads
             (lead_id, owner_jid, whatsapp_number, contact_name, state, selected_service, sub_service, current_question_id, answers_json, lead_status, priority, pricing_requested, meeting_status, document_received, document_review_due_at, direct_response_requested, direct_response_due_at, last_message_at, reminder_sent, initial_ack_sent, enquiry_created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $17, COALESCE($18, NOW()), $19, $20, COALESCE($21, NOW()))`,
          [
            lead.lead_id,
            lead.owner_jid ?? null,
            lead.whatsapp_number,
            lead.contact_name ?? '',
            lead.state ?? 'awaiting_intent',
            lead.selected_service ?? null,
            lead.sub_service ?? null,
            lead.current_question_id ?? null,
            JSON.stringify(lead.answers_json ?? {}),
            lead.lead_status ?? 'New',
            lead.priority ?? 'Normal',
            lead.pricing_requested ?? false,
            lead.meeting_status ?? 'Not requested',
            lead.document_received ?? false,
            lead.document_review_due_at ?? null,
            lead.direct_response_requested ?? false,
            lead.direct_response_due_at ?? null,
            lead.last_message_at ?? null,
            lead.reminder_sent ?? false,
            lead.initial_ack_sent ?? false,
            lead.enquiry_created_at ?? null,
          ],
        );
      }
    }

    if (Array.isArray(payload.data.personal_callback_queue)) {
      await client.query('TRUNCATE TABLE personal_callback_queue RESTART IDENTITY');
      for (const q of payload.data.personal_callback_queue) {
        await client.query(
          `INSERT INTO personal_callback_queue
             (owner_jid, whatsapp_number, contact_name, lead_id, reason, status, due_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, NOW()))`,
          [
            q.owner_jid ?? null,
            q.whatsapp_number,
            q.contact_name ?? '',
            q.lead_id ?? null,
            q.reason ?? 'Direct conversation requested',
            q.status ?? 'pending',
            q.due_at,
            q.created_at ?? null,
          ],
        );
      }
    }

    await client.query('COMMIT');
    await logActivity({
      eventType: 'system',
      payloadSummary: `Restored backup snapshot: ${req.params.filename}`,
    });
    res.json({ ok: true, restored: payload.counts });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to restore backup',
    });
  } finally {
    client.release();
  }
});

backupsRouter.delete('/:filename', async (req, res) => {
  const dir = await ensureBackupDir();
  const fullPath = resolveSafeBackupPath(dir, String(req.params.filename ?? ''));
  if (!fullPath) {
    res.status(400).json({ error: 'Invalid backup filename' });
    return;
  }

  try {
    await fs.unlink(fullPath);
    res.json({ ok: true });
  } catch {
    res.status(404).json({ error: 'Backup not found' });
  }
});
