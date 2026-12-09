import { Router } from 'express';
import { query, queryEvolution, logActivity } from '../db.js';
import { evolutionClient } from '../evolution.js';
import { getRequestOwnerJid, requireConnectedDevice } from '../whatsappState.js';

export const statusesRouter = Router();
const inFlightStatusIds = new Set<number>();

statusesRouter.get('/', async (_req, res) => {
  const result = await query(
    'SELECT * FROM status_schedules ORDER BY scheduled_time ASC, id ASC',
  );
  res.json(result.rows);
});

statusesRouter.get('/posted', requireConnectedDevice, async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  try {
    const result = await queryEvolution(`
      SELECT
        m.id AS record_id,
        m.key->>'id' AS wa_message_id,
        m."messageType" AS message_type,
        COALESCE(
          m.message->'extendedTextMessage'->>'text',
          m.message->>'conversation',
          m.message->'imageMessage'->>'caption',
          m.message->'videoMessage'->>'caption',
          ''
        ) AS content_text,
        COALESCE(
          m.message->'imageMessage'->>'url',
          m.message->'videoMessage'->>'url'
        ) AS media_url,
        to_timestamp(m."messageTimestamp") AS posted_at,
        m.status AS delivery_status,
        COUNT(DISTINCT u.participant) FILTER (WHERE u.status IN ('READ', 'PLAYED'))::int AS view_count,
        COALESCE(
          ARRAY_AGG(DISTINCT u.participant) FILTER (WHERE u.status IN ('READ', 'PLAYED') AND u.participant IS NOT NULL),
          '{}'
        ) AS viewers
      FROM "Message" m
      INNER JOIN "Instance" i ON i.id = m."instanceId"
      LEFT JOIN "MessageUpdate" u
        ON u."keyId" = m.key->>'id'
       AND u."remoteJid" = 'status@broadcast'
      WHERE i."ownerJid" = $1
        AND m.key->>'remoteJid' = 'status@broadcast'
        AND m.key->>'fromMe' = 'true'
      GROUP BY m.id, m.key, m."messageType", m.message, m."messageTimestamp", m.status
      ORDER BY m."messageTimestamp" DESC
      LIMIT 30
    `, [ownerJid]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load posted WhatsApp statuses',
    });
  }
});

statusesRouter.delete('/posted/:waMessageId', requireConnectedDevice, async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const waMessageId = String(req.params.waMessageId ?? '');
  if (!waMessageId) {
    res.status(400).json({ error: 'waMessageId is required' });
    return;
  }

  let evolutionError: string | null = null;
  try {
    await evolutionClient.deleteStatusMessage(waMessageId);
  } catch (err) {
    evolutionError = err instanceof Error ? err.message : 'Failed to delete from WhatsApp';
  }

  await queryEvolution(
    `DELETE FROM "Message" m
     USING "Instance" i
     WHERE m."instanceId" = i.id
       AND i."ownerJid" = $1
       AND m.key->>'remoteJid' = 'status@broadcast'
       AND m.key->>'id' = $2`,
    [ownerJid, waMessageId],
  );

  await logActivity({
    ownerJid,
    eventType: 'system',
    recipient: 'status@broadcast',
    payloadSummary: evolutionError
      ? `Removed posted status ${waMessageId} from dashboard (WhatsApp note: ${evolutionError})`
      : `Deleted posted WhatsApp status ${waMessageId}`,
    status: evolutionError ? 'skipped' : 'success',
  });

  res.json({ ok: true, warning: evolutionError });
});

statusesRouter.post('/', async (req, res) => {
  const {
    title,
    content_type = 'text',
    message_text,
    media_url = null,
    bg_color = '#1E293B',
    scheduled_time,
    scheduled_times,
    days_of_week = [1, 2, 3, 4, 5],
    timezone = 'Asia/Kolkata',
    is_active = true,
  } = req.body ?? {};

  const timesArray: string[] = Array.isArray(scheduled_times) && scheduled_times.length > 0
    ? scheduled_times.map((t: unknown) => String(t).slice(0, 5))
    : scheduled_time
      ? [String(scheduled_time).slice(0, 5)]
      : [];

  if (!title || !message_text || timesArray.length === 0) {
    res.status(400).json({ error: 'title, message_text, and at least one scheduled time are required' });
    return;
  }

  const primaryTime = timesArray[0];

  const result = await query(
    `INSERT INTO status_schedules
       (title, content_type, message_text, media_url, bg_color, scheduled_time, scheduled_times, days_of_week, timezone, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      title,
      content_type,
      message_text,
      media_url,
      bg_color,
      primaryTime,
      timesArray,
      days_of_week,
      timezone,
      is_active,
    ],
  );

  res.status(201).json(result.rows[0]);
});

statusesRouter.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const {
    title,
    content_type,
    message_text,
    media_url,
    bg_color,
    scheduled_time,
    scheduled_times,
    days_of_week,
    timezone,
    is_active,
  } = req.body ?? {};

  const timesArray: string[] | null =
    Array.isArray(scheduled_times) && scheduled_times.length > 0
      ? scheduled_times.map((t: unknown) => String(t).slice(0, 5))
      : scheduled_time
        ? [String(scheduled_time).slice(0, 5)]
        : null;

  const primaryTime = timesArray ? timesArray[0] : null;

  const result = await query(
    `UPDATE status_schedules
     SET title = COALESCE($1, title),
         content_type = COALESCE($2, content_type),
         message_text = COALESCE($3, message_text),
         media_url = COALESCE($4, media_url),
         bg_color = COALESCE($5, bg_color),
         scheduled_time = COALESCE($6, scheduled_time),
         scheduled_times = COALESCE($7, scheduled_times),
         days_of_week = COALESCE($8, days_of_week),
         timezone = COALESCE($9, timezone),
         is_active = COALESCE($10, is_active),
         last_slot_key = CASE WHEN $7 IS NOT NULL THEN NULL ELSE last_slot_key END,
         updated_at = NOW()
     WHERE id = $11
     RETURNING *`,
    [
      title,
      content_type,
      message_text,
      media_url,
      bg_color,
      primaryTime,
      timesArray,
      days_of_week,
      timezone,
      is_active,
      id,
    ],
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Status schedule not found' });
    return;
  }
  res.json(result.rows[0]);
});

statusesRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const result = await query('DELETE FROM status_schedules WHERE id = $1', [id]);
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Status schedule not found' });
    return;
  }
  res.json({ ok: true });
});

statusesRouter.post('/:id/post-now', requireConnectedDevice, async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const id = Number(req.params.id);
  if (inFlightStatusIds.has(id)) {
    res.status(409).json({ error: 'This status is already being posted' });
    return;
  }

  const existing = await query('SELECT * FROM status_schedules WHERE id = $1', [id]);
  const schedule = existing.rows[0];
  if (!schedule) {
    res.status(404).json({ error: 'Status schedule not found' });
    return;
  }

  inFlightStatusIds.add(id);
  await query('UPDATE status_schedules SET last_posted_at = NOW() WHERE id = $1', [id]);

  // Fetch only valid @s.whatsapp.net contact JIDs (excluding @lid / @g.us which cause WhatsApp 400 errors)
  const contactsRes = await queryEvolution<{ remoteJid: string }>(
    `SELECT DISTINCT c."remoteJid"
     FROM "Contact" c
     INNER JOIN "Instance" i ON i.id = c."instanceId"
     WHERE i."ownerJid" = $1
       AND c."remoteJid" LIKE '%@s.whatsapp.net'
     UNION
     SELECT DISTINCT ch."remoteJid"
     FROM "Chat" ch
     INNER JOIN "Instance" i ON i.id = ch."instanceId"
     WHERE i."ownerJid" = $1
       AND ch."remoteJid" LIKE '%@s.whatsapp.net'`,
    [ownerJid],
  );
  const validJids = contactsRes.rows.map((r) => r.remoteJid);
  if (validJids.length === 0) {
    inFlightStatusIds.delete(id);
    res.status(400).json({
      error:
        'No WhatsApp contacts synced yet for this device. Send or receive at least one message on your linked WhatsApp phone, then try again.',
    });
    return;
  }

  const isMedia =
    (schedule.content_type === 'image' || schedule.content_type === 'video') &&
    Boolean(schedule.media_url);
  const mediaType =
    schedule.content_type === 'video' ? 'video' : schedule.content_type === 'image' ? 'image' : 'text';

  const sendPromise = evolutionClient
    .sendStatus({
      type: isMedia ? mediaType : 'text',
      content: isMedia ? schedule.media_url : schedule.message_text,
      caption: isMedia ? schedule.message_text : undefined,
      backgroundColor: schedule.bg_color,
      statusJidList: validJids,
      allContacts: false,
    })
    .then(async () => {
      await logActivity({
        ownerJid,
        eventType: 'status_post',
        recipient: 'status@broadcast',
        payloadSummary: `Manual status posted: ${schedule.title}`,
        status: 'success',
      });
    })
    .catch(async (err) => {
      const message = err instanceof Error ? err.message : 'Failed to post status';
      await logActivity({
        ownerJid,
        eventType: 'error',
        recipient: 'status@broadcast',
        payloadSummary: `Failed manual status (${schedule.title}): ${message}`,
        status: 'failed',
      });
      throw err;
    })
    .finally(() => {
      inFlightStatusIds.delete(id);
    });

  // Return promptly if Evolution API takes >15s so Cloudflare Tunnel never hits 504
  const timeoutResult = await Promise.race([
    sendPromise.then(() => 'done' as const),
    new Promise<'pending'>((resolve) => setTimeout(() => resolve('pending'), 15000)),
  ]).catch((err) => err as Error);

  if (timeoutResult instanceof Error) {
    res.status(400).json({ error: timeoutResult.message });
    return;
  }

  res.status(timeoutResult === 'pending' ? 202 : 200).json({
    ok: true,
    queued: timeoutResult === 'pending',
  });
});
