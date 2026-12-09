import { Router } from 'express';
import { query, logActivity } from '../db.js';
import { evolutionClient } from '../evolution.js';
import { config } from '../config.js';
import { getRequestOwnerJid, requireConnectedDevice } from '../whatsappState.js';

export const groupsRouter = Router();

groupsRouter.use(requireConnectedDevice);

groupsRouter.get('/', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const result = await query(
    `SELECT * FROM whatsapp_groups
     WHERE owner_jid = $1
     ORDER BY is_selected DESC, name ASC`,
    [ownerJid],
  );
  res.json(result.rows);
});

groupsRouter.post('/sync', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  try {
    const groups = await evolutionClient.fetchAllGroups();
    for (const g of groups) {
      await query(
        `INSERT INTO whatsapp_groups (owner_jid, jid, name, subject_owner, participant_count, synced_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (owner_jid, jid) DO UPDATE
         SET name = EXCLUDED.name,
             subject_owner = EXCLUDED.subject_owner,
             participant_count = EXCLUDED.participant_count,
             synced_at = NOW()`,
        [ownerJid, g.id, g.subject ?? g.id, g.subjectOwner ?? null, g.size ?? 0],
      );
    }

    await logActivity({
      ownerJid,
      eventType: 'system',
      payloadSummary: `Synced ${groups.length} WhatsApp groups`,
    });

    const updated = await query(
      `SELECT * FROM whatsapp_groups
       WHERE owner_jid = $1
       ORDER BY is_selected DESC, name ASC`,
      [ownerJid],
    );
    res.json({ count: groups.length, groups: updated.rows });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to sync WhatsApp groups',
    });
  }
});

groupsRouter.patch('/:id', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const id = Number(req.params.id);
  const { is_selected, category } = req.body ?? {};
  const result = await query(
    `UPDATE whatsapp_groups
     SET is_selected = COALESCE($1, is_selected),
         category = COALESCE($2, category)
     WHERE id = $3 AND owner_jid = $4
     RETURNING *`,
    [is_selected, category, id, ownerJid],
  );
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Group not found' });
    return;
  }
  res.json(result.rows[0]);
});

groupsRouter.get('/broadcasts', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const result = await query(
    `SELECT * FROM group_broadcasts
     WHERE owner_jid = $1
     ORDER BY created_at DESC`,
    [ownerJid],
  );
  res.json(result.rows);
});

groupsRouter.post('/broadcasts', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const {
    title,
    message_text,
    media_type = 'text',
    media_url = null,
    target_group_jids = [],
    schedule_cron = null,
    scheduled_times = [],
    days_of_week = [0, 1, 2, 3, 4, 5, 6],
    timezone = 'Asia/Kolkata',
    is_active = true,
    next_run_at = null,
    status,
  } = req.body ?? {};

  if (!title || !message_text || !Array.isArray(target_group_jids)) {
    res.status(400).json({ error: 'title, message_text, and target_group_jids[] are required' });
    return;
  }

  const normalizedTimes = Array.isArray(scheduled_times)
    ? scheduled_times.map((t: unknown) => String(t).slice(0, 5))
    : [];

  const effectiveStatus =
    status ?? (next_run_at || normalizedTimes.length > 0 ? 'scheduled' : 'draft');

  const result = await query(
    `INSERT INTO group_broadcasts
       (owner_jid, title, message_text, media_type, media_url, target_group_jids, schedule_cron, scheduled_times, days_of_week, timezone, is_active, next_run_at, status)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13)
     RETURNING *`,
    [
      ownerJid,
      title,
      message_text,
      media_type,
      media_url,
      JSON.stringify(target_group_jids),
      schedule_cron,
      normalizedTimes,
      days_of_week,
      timezone,
      is_active,
      next_run_at,
      effectiveStatus,
    ],
  );
  res.status(201).json(result.rows[0]);
});

groupsRouter.put('/broadcasts/:id', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const id = Number(req.params.id);
  const {
    title,
    message_text,
    media_type,
    media_url,
    target_group_jids,
    scheduled_times,
    days_of_week,
    timezone,
    is_active,
    next_run_at,
    status,
  } = req.body ?? {};

  const normalizedTimes = Array.isArray(scheduled_times)
    ? scheduled_times.map((t: unknown) => String(t).slice(0, 5))
    : null;

  const result = await query(
    `UPDATE group_broadcasts
     SET title = COALESCE($1, title),
         message_text = COALESCE($2, message_text),
         media_type = COALESCE($3, media_type),
         media_url = $4,
         target_group_jids = COALESCE($5::jsonb, target_group_jids),
         scheduled_times = COALESCE($6, scheduled_times),
         days_of_week = COALESCE($7, days_of_week),
         timezone = COALESCE($8, timezone),
         is_active = COALESCE($9, is_active),
         next_run_at = $10,
         status = COALESCE($11, status),
         last_slot_key = CASE WHEN $6 IS NOT NULL THEN NULL ELSE last_slot_key END,
         updated_at = NOW()
     WHERE id = $12 AND owner_jid = $13
     RETURNING *`,
    [
      title,
      message_text,
      media_type,
      media_url ?? null,
      target_group_jids ? JSON.stringify(target_group_jids) : null,
      normalizedTimes,
      days_of_week,
      timezone,
      is_active,
      next_run_at ?? null,
      status,
      id,
      ownerJid,
    ],
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Broadcast not found' });
    return;
  }
  res.json(result.rows[0]);
});

groupsRouter.delete('/broadcasts/:id', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const id = Number(req.params.id);
  const result = await query(
    'DELETE FROM group_broadcasts WHERE id = $1 AND owner_jid = $2',
    [id, ownerJid],
  );
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Broadcast not found' });
    return;
  }
  res.json({ ok: true });
});

groupsRouter.post('/broadcasts/:id/send-now', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const id = Number(req.params.id);
  const existing = await query(
    'SELECT * FROM group_broadcasts WHERE id = $1 AND owner_jid = $2',
    [id, ownerJid],
  );
  const broadcast = existing.rows[0];
  if (!broadcast) {
    res.status(404).json({ error: 'Broadcast not found' });
    return;
  }

  try {
    const webhookRes = await fetch(`${config.n8nWebhookBaseUrl}/group-broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ broadcast_id: id, owner_jid: ownerJid }),
    });

    if (!webhookRes.ok) {
      const errText = await webhookRes.text();
      throw new Error(`n8n webhook returned ${webhookRes.status}: ${errText}`);
    }

    res.json({ ok: true, triggered: true, broadcast_id: id });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to trigger n8n group broadcast',
    });
  }
});
