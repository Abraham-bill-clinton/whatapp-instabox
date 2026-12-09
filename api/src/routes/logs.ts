import { Router } from 'express';
import { query } from '../db.js';
import { getRequestOwnerJid, requireConnectedDevice } from '../whatsappState.js';

export const logsRouter = Router();

logsRouter.use(requireConnectedDevice);

logsRouter.get('/', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  const eventType = req.query.event_type as string | undefined;

  const result = eventType
    ? await query(
        `SELECT * FROM activity_logs
         WHERE owner_jid = $1 AND event_type = $2
         ORDER BY created_at DESC LIMIT $3`,
        [ownerJid, eventType, limit],
      )
    : await query(
        `SELECT * FROM activity_logs
         WHERE owner_jid = $1
         ORDER BY created_at DESC LIMIT $2`,
        [ownerJid, limit],
      );

  res.json(result.rows);
});

logsRouter.get('/stats/today', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const result = await query(
    `SELECT
       COUNT(*) FILTER (WHERE event_type = 'ai_reply' AND status = 'success') AS ai_replies_today,
       COUNT(*) FILTER (WHERE event_type = 'status_post' AND status = 'success') AS statuses_today,
       COUNT(*) FILTER (WHERE event_type = 'group_share' AND status = 'success') AS group_shares_today,
       COUNT(*) FILTER (WHERE status = 'failed') AS errors_today
     FROM activity_logs
     WHERE owner_jid = $1
       AND created_at >= CURRENT_DATE`,
    [ownerJid],
  );
  res.json(result.rows[0]);
});
