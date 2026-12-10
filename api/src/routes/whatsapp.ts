import { Router } from 'express';
import { config } from '../config.js';
import { evolutionClient } from '../evolution.js';
import { logActivity, query, queryEvolution } from '../db.js';
import { getActiveWhatsappDevice } from '../whatsappState.js';

export const whatsappRouter = Router();

async function purgeDeviceData(ownerJid: string | null): Promise<void> {
  // Remove Evolution DB cached contacts, chats, messages, and view updates for this instance
  await queryEvolution(
    `DELETE FROM "MessageUpdate" mu
     USING "Instance" i
     WHERE mu."instanceId" = i.id AND i.name = $1`,
    [config.evolutionInstance],
  );
  await queryEvolution(
    `DELETE FROM "Message" m
     USING "Instance" i
     WHERE m."instanceId" = i.id AND i.name = $1`,
    [config.evolutionInstance],
  );
  await queryEvolution(
    `DELETE FROM "Contact" c
     USING "Instance" i
     WHERE c."instanceId" = i.id AND i.name = $1`,
    [config.evolutionInstance],
  );
  await queryEvolution(
    `DELETE FROM "Chat" ch
     USING "Instance" i
     WHERE ch."instanceId" = i.id AND i.name = $1`,
    [config.evolutionInstance],
  );

  // Remove app DB device-scoped records when unlinking
  if (ownerJid) {
    await query('DELETE FROM activity_logs WHERE owner_jid = $1', [ownerJid]);
    await query('DELETE FROM whatsapp_groups WHERE owner_jid = $1', [ownerJid]);
    await query('DELETE FROM group_broadcasts WHERE owner_jid = $1', [ownerJid]);
    await query('DELETE FROM conversation_memory WHERE owner_jid = $1', [ownerJid]);
    await query('DELETE FROM sender_cooldowns WHERE owner_jid = $1', [ownerJid]);
  }
}

whatsappRouter.get('/status', async (_req, res) => {
  const device = await getActiveWhatsappDevice();
  res.json(device);
});

whatsappRouter.post('/connect', async (_req, res) => {
  try {
    const current = await getActiveWhatsappDevice();
    if (current.connected) {
      res.json({ connected: true, ownerJid: current.ownerJid });
      return;
    }

    // If Baileys is stuck in 'connecting' or unreachable, cleanly recreate the instance
    if (current.state === 'connecting') {
      try {
        await evolutionClient.deleteInstance();
      } catch {
        // Ignore if not present
      }
    }

    try {
      await evolutionClient.createInstance();
    } catch {
      // Instance may already exist; proceed to connect
    }

    let qr = await evolutionClient.connectInstance();
    if (!qr.base64 && !qr.code) {
      try {
        await evolutionClient.deleteInstance();
        await evolutionClient.createInstance();
        qr = await evolutionClient.connectInstance();
      } catch {
        // Fall through with original response
      }
    }

    res.json(qr);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to initialize WhatsApp connection',
    });
  }
});

whatsappRouter.post('/pair-code', async (req, res) => {
  const rawPhone = typeof req.body?.phone_number === 'string' ? req.body.phone_number : '';
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) {
    res.status(400).json({
      error: `Include country code without + (e.g. 91${digits})`,
    });
    return;
  }
  if (digits.length < 11 || digits.length > 15) {
    res.status(400).json({ error: 'Enter a valid phone number with country code (e.g. 919876543210)' });
    return;
  }

  try {
    try {
      await evolutionClient.deleteInstance();
      await new Promise((resolve) => setTimeout(resolve, 500));
    } catch {
      // Ignore if not present
    }

    await evolutionClient.createInstance(digits);

    let pairingCode: string | null = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 1500 : 1000));
      const result = await evolutionClient.connectWithNumber(digits);
      const candidate = typeof result.pairingCode === 'string' ? result.pairingCode.trim() : '';
      if (candidate && candidate.length <= 16 && !candidate.includes('@')) {
        pairingCode =
          candidate.length === 8 && !candidate.includes('-')
            ? `${candidate.slice(0, 4)}-${candidate.slice(4)}`
            : candidate;
        break;
      }
    }

    if (!pairingCode) {
      res.status(502).json({ error: 'Evolution API did not return an 8-digit pairing code. Try again or use QR.' });
      return;
    }
    res.json({ pairingCode });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate pairing code',
    });
  }
});

whatsappRouter.post('/reset', async (_req, res) => {
  try {
    const current = await getActiveWhatsappDevice();
    await purgeDeviceData(current.ownerJid);
    try {
      await evolutionClient.logoutInstance();
    } catch {
      // Ignore if already logged out
    }
    try {
      await evolutionClient.deleteInstance();
    } catch {
      // Ignore if not found
    }
    await evolutionClient.createInstance();
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to reset WhatsApp session',
    });
  }
});

whatsappRouter.post('/logout', async (_req, res) => {
  try {
    const current = await getActiveWhatsappDevice();
    let ownerJid = current.ownerJid;
    if (!ownerJid) {
      const dbRes = await queryEvolution<{ ownerJid: string | null }>(
        'SELECT "ownerJid" FROM "Instance" WHERE name = $1 LIMIT 1',
        [config.evolutionInstance],
      );
      ownerJid = dbRes.rows[0]?.ownerJid ?? null;
    }

    try {
      await evolutionClient.logoutInstance();
      // Give Baileys time to send the companion-device unlink packet to WhatsApp servers before deleting the instance
      await new Promise((resolve) => setTimeout(resolve, 1500));
    } catch {
      // Ignore if already logged out
    }
    await purgeDeviceData(ownerJid);
    try {
      await evolutionClient.deleteInstance();
    } catch {
      // Ignore if not found
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to logout WhatsApp instance',
    });
  }
});
