import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { queryEvolution } from './db.js';
import { evolutionClient } from './evolution.js';

export type ActiveWhatsappDevice = {
  connected: boolean;
  state: string;
  ownerJid: string | null;
  profileName: string | null;
};

export async function getActiveWhatsappDevice(): Promise<ActiveWhatsappDevice> {
  try {
    const [stateRes, dbRes] = await Promise.all([
      evolutionClient.getConnectionState(),
      queryEvolution<{ ownerJid: string | null; profileName: string | null }>(
        'SELECT "ownerJid", "profileName" FROM "Instance" WHERE name = $1 LIMIT 1',
        [config.evolutionInstance],
      ),
    ]);
    const state = stateRes.instance?.state ?? 'unknown';
    const connected = state === 'open';
    const row = dbRes.rows[0];
    return {
      connected,
      state,
      ownerJid: connected ? (row?.ownerJid ?? null) : null,
      profileName: connected ? (row?.profileName ?? null) : null,
    };
  } catch {
    return {
      connected: false,
      state: 'unreachable',
      ownerJid: null,
      profileName: null,
    };
  }
}

export async function requireConnectedDevice(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const device = await getActiveWhatsappDevice();
  if (!device.connected || !device.ownerJid) {
    res.status(409).json({
      code: 'WHATSAPP_DISCONNECTED',
      error: 'Link a WhatsApp device to view device logs and data',
    });
    return;
  }
  (req as Request & { ownerJid?: string }).ownerJid = device.ownerJid;
  next();
}

export function getRequestOwnerJid(req: Request): string {
  return (req as Request & { ownerJid?: string }).ownerJid ?? '';
}
