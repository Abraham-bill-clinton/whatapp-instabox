import { config } from './config.js';

interface EvolutionRequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
}

async function evolutionRequest<T>(
  path: string,
  options: EvolutionRequestOptions = {},
): Promise<T> {
  const url = `${config.evolutionApiUrl}${path}`;
  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.evolutionApiKey,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Evolution API ${res.status} (${path}): ${errorText}`);
  }

  return (await res.json()) as T;
}

export interface EvolutionGroup {
  id: string;
  subject: string;
  subjectOwner?: string;
  size?: number;
}

export const evolutionClient = {
  createInstance: (phoneNumber?: string) =>
    evolutionRequest('/instance/create', {
      method: 'POST',
      body: {
        instanceName: config.evolutionInstance,
        integration: 'WHATSAPP-BAILEYS',
        qrcode: !phoneNumber,
        ...(phoneNumber ? { number: phoneNumber } : {}),
      },
    }),

  getConnectionState: () =>
    evolutionRequest<{ instance?: { state?: string } }>(
      `/instance/connectionState/${encodeURIComponent(config.evolutionInstance)}`,
    ),

  connectInstance: () =>
    evolutionRequest<{ base64?: string; code?: string; pairingCode?: string; count?: number }>(
      `/instance/connect/${encodeURIComponent(config.evolutionInstance)}`,
    ),

  connectWithNumber: (phoneNumber: string) =>
    evolutionRequest<{ pairingCode?: string; code?: string }>(
      `/instance/connect/${encodeURIComponent(config.evolutionInstance)}?number=${encodeURIComponent(phoneNumber)}`,
    ),

  logoutInstance: () =>
    evolutionRequest(
      `/instance/logout/${encodeURIComponent(config.evolutionInstance)}`,
      { method: 'DELETE' },
    ),

  deleteInstance: () =>
    evolutionRequest(
      `/instance/delete/${encodeURIComponent(config.evolutionInstance)}`,
      { method: 'DELETE' },
    ),

  fetchAllGroups: () =>
    evolutionRequest<EvolutionGroup[]>(
      `/group/fetchAllGroups/${encodeURIComponent(config.evolutionInstance)}?getParticipants=false`,
    ),

  sendStatus: (payload: {
    type: 'text' | 'image' | 'video';
    content: string;
    caption?: string;
    backgroundColor?: string;
    allContacts?: boolean;
    statusJidList?: string[];
  }) =>
    evolutionRequest(`/message/sendStatus/${encodeURIComponent(config.evolutionInstance)}`, {
      method: 'POST',
      body: {
        type: payload.type,
        content: payload.content,
        caption: payload.caption,
        backgroundColor: payload.backgroundColor ?? '#1E293B',
        font: 1,
        allContacts: payload.statusJidList ? false : (payload.allContacts ?? true),
        ...(payload.statusJidList ? { statusJidList: payload.statusJidList } : {}),
      },
    }),

  sendText: (recipient: string, text: string) =>
    evolutionRequest(`/message/sendText/${encodeURIComponent(config.evolutionInstance)}`, {
      method: 'POST',
      body: {
        number: recipient,
        text,
      },
    }),

  deleteStatusMessage: (waMessageId: string) =>
    evolutionRequest(
      `/chat/deleteMessageForEveryone/${encodeURIComponent(config.evolutionInstance)}`,
      {
        method: 'DELETE',
        body: {
          id: waMessageId,
          remoteJid: 'status@broadcast',
          fromMe: true,
        },
      },
    ),
};
