import { Router } from 'express';
import { query, queryEvolution } from '../db.js';
import { getRequestOwnerJid, requireConnectedDevice } from '../whatsappState.js';

export const chatsRouter = Router();

chatsRouter.use(requireConnectedDevice);

function extractPhoneNumber(remoteJid: string): string | null {
  if (!remoteJid.endsWith('@s.whatsapp.net')) return null;
  const digits = remoteJid.replace('@s.whatsapp.net', '').trim();
  if (!digits || digits === '0') return null;
  return `+${digits}`;
}

chatsRouter.get('/', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  try {
    const [evoRes, groupsRes] = await Promise.all([
      queryEvolution<{
        remote_jid: string;
        chat_name: string | null;
        contact_name: string | null;
        incoming_push_name: string | null;
        is_group: boolean;
        last_message: string;
        last_message_at: string;
        message_count: number;
      }>(
        `
        WITH normalized AS (
          SELECT
            CASE
              WHEN m.key->>'remoteJid' LIKE '%@lid' AND NULLIF(m.key->>'remoteJidAlt', '') IS NOT NULL
                THEN m.key->>'remoteJidAlt'
              ELSE m.key->>'remoteJid'
            END AS canonical_jid,
            m."instanceId",
            m."pushName",
            m."messageType",
            m."messageTimestamp",
            COALESCE((m.key->>'fromMe')::boolean, false) AS from_me,
            COALESCE(
              m.message->>'conversation',
              m.message->'extendedTextMessage'->>'text',
              m.message->'imageMessage'->>'caption',
              m.message->'videoMessage'->>'caption',
              '[' || m."messageType" || ']'
            ) AS text_content
          FROM "Message" m
          INNER JOIN "Instance" i ON i.id = m."instanceId"
          WHERE i."ownerJid" = $1
            AND COALESCE(m.key->>'remoteJid', '') <> ''
            AND m.key->>'remoteJid' <> 'status@broadcast'
        ),
        grouped AS (
          SELECT
            canonical_jid,
            MAX("instanceId") AS instance_id,
            COUNT(*)::int AS message_count,
            MAX("messageTimestamp") AS max_ts,
            MAX(CASE WHEN NOT from_me THEN NULLIF("pushName", '') END) AS incoming_push_name
          FROM normalized
          GROUP BY canonical_jid
        )
        SELECT
          g.canonical_jid AS remote_jid,
          NULLIF(ch.name, '') AS chat_name,
          NULLIF(ct."pushName", '') AS contact_name,
          g.incoming_push_name,
          (g.canonical_jid LIKE '%@g.us') AS is_group,
          COALESCE(latest.text_content, '') AS last_message,
          to_timestamp(g.max_ts) AS last_message_at,
          g.message_count
        FROM grouped g
        LEFT JOIN "Chat" ch
          ON ch."instanceId" = g.instance_id AND ch."remoteJid" = g.canonical_jid
        LEFT JOIN "Contact" ct
          ON ct."instanceId" = g.instance_id AND ct."remoteJid" = g.canonical_jid
        LEFT JOIN LATERAL (
          SELECT n.text_content
          FROM normalized n
          WHERE n.canonical_jid = g.canonical_jid
          ORDER BY n."messageTimestamp" DESC
          LIMIT 1
        ) latest ON TRUE
        ORDER BY g.max_ts DESC
        LIMIT 200
        `,
        [ownerJid],
      ),
      query<{ jid: string; name: string }>(
        `SELECT jid, name FROM whatsapp_groups WHERE owner_jid = $1`,
        [ownerJid],
      ),
    ]);

    const groupNames = new Map(groupsRes.rows.map((g) => [g.jid, g.name]));
    const chats = evoRes.rows.map((row) => {
      const phoneNumber = extractPhoneNumber(row.remote_jid);
      const groupName = row.is_group ? groupNames.get(row.remote_jid) ?? null : null;
      const displayName =
        row.contact_name ||
        row.chat_name ||
        groupName ||
        row.incoming_push_name ||
        phoneNumber ||
        row.remote_jid;

      return {
        remote_jid: row.remote_jid,
        phone_number: phoneNumber,
        display_name: displayName,
        is_group: row.is_group,
        last_message: row.last_message,
        last_message_at: row.last_message_at,
        message_count: row.message_count,
      };
    });

    res.json(chats);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load chat list',
    });
  }
});

chatsRouter.get('/:remoteJid/messages', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const remoteJid = String(req.params.remoteJid ?? '');
  const limit = Math.min(Number(req.query.limit ?? 150), 500);

  if (!remoteJid) {
    res.status(400).json({ error: 'remoteJid is required' });
    return;
  }

  try {
    const [msgRes, aiRes] = await Promise.all([
      queryEvolution<{
        id: string;
        wa_message_id: string;
        from_me: boolean;
        push_name: string | null;
        message_type: string;
        text_content: string;
        media_url: string | null;
        sent_at: string;
      }>(
        `
        SELECT * FROM (
          SELECT
            m.id,
            m.key->>'id' AS wa_message_id,
            COALESCE((m.key->>'fromMe')::boolean, false) AS from_me,
            m."pushName" AS push_name,
            m."messageType" AS message_type,
            COALESCE(
              m.message->>'conversation',
              m.message->'extendedTextMessage'->>'text',
              m.message->'imageMessage'->>'caption',
              m.message->'videoMessage'->>'caption',
              ''
            ) AS text_content,
            COALESCE(
              m.message->'imageMessage'->>'url',
              m.message->'videoMessage'->>'url'
            ) AS media_url,
            to_timestamp(m."messageTimestamp") AS sent_at,
            m."messageTimestamp" AS ts
          FROM "Message" m
          INNER JOIN "Instance" i ON i.id = m."instanceId"
          WHERE i."ownerJid" = $1
            AND (
              m.key->>'remoteJid' = $2
              OR m.key->>'remoteJidAlt' = $2
            )
          ORDER BY m."messageTimestamp" DESC
          LIMIT $3
        ) sub
        ORDER BY sub.ts ASC
        `,
        [ownerJid, remoteJid, limit],
      ),
      query<{ message: string }>(
        `SELECT message FROM conversation_memory
         WHERE owner_jid = $1 AND sender_jid = $2 AND role = 'assistant'
         ORDER BY created_at DESC LIMIT 50`,
        [ownerJid, remoteJid],
      ),
    ]);

    const aiReplies = new Set(aiRes.rows.map((r) => r.message.trim()));
    const messages = msgRes.rows.map((m) => ({
      ...m,
      push_name: m.push_name ?? (m.from_me ? 'You' : remoteJid),
      is_ai_reply: m.from_me && aiReplies.has(m.text_content.trim()),
    }));

    res.json(messages);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load messages',
    });
  }
});

chatsRouter.get('/:remoteJid/export', async (req, res) => {
  const ownerJid = getRequestOwnerJid(req);
  const remoteJid = String(req.params.remoteJid ?? '');
  try {
    const msgRes = await queryEvolution(
      `
      SELECT
        m.key->>'id' AS wa_message_id,
        COALESCE((m.key->>'fromMe')::boolean, false) AS from_me,
        m."pushName" AS push_name,
        m."messageType" AS message_type,
        COALESCE(
          m.message->>'conversation',
          m.message->'extendedTextMessage'->>'text',
          m.message->'imageMessage'->>'caption',
          m.message->'videoMessage'->>'caption',
          ''
        ) AS text_content,
        to_timestamp(m."messageTimestamp") AS sent_at
      FROM "Message" m
      INNER JOIN "Instance" i ON i.id = m."instanceId"
      WHERE i."ownerJid" = $1
        AND (
          m.key->>'remoteJid' = $2
          OR m.key->>'remoteJidAlt' = $2
        )
      ORDER BY m."messageTimestamp" ASC
      `,
      [ownerJid, remoteJid],
    );

    const safeName = remoteJid.replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="chat-${safeName}.json"`);
    res.send(
      JSON.stringify({ owner_jid: ownerJid, remote_jid: remoteJid, messages: msgRes.rows }, null, 2),
    );
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to export chat',
    });
  }
});
