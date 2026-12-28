import type {
  ActivityEventType,
  ActivityLog,
  AiSettings,
  AiSettingsUpdate,
  AuthUser,
  BackupEntry,
  ChatMessage,
  ChatSummary,
  DetectModelsResponse,
  EnquiryLead,
  EnquirySettings,
  EnquiryTemplate,
  GroupBroadcast,
  GroupBroadcastInput,
  PairCodeResponse,
  PersonalCallbackItem,
  PostedStatus,
  QrConnectResponse,
  StatusSchedule,
  StatusScheduleInput,
  TodayStats,
  WhatsappConnectionState,
  WhatsappGroup,
} from '@/types/automation';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(text) as { error?: string; code?: string };
      if (parsed.error) message = parsed.error;
      if (parsed.code) code = parsed.code;
    } catch {
      if (text) message = text;
    }
    throw new ApiError(message, res.status, code);
  }

  return (await res.json()) as T;
}

export const api = {
  auth: {
    me: () => request<{ user: AuthUser }>('/auth/me'),
    login: (email: string, password: string) =>
      request<{ user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: { email, password },
      }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  },
  whatsapp: {
    getStatus: () => request<WhatsappConnectionState>('/whatsapp/status'),
    connect: () => request<QrConnectResponse>('/whatsapp/connect', { method: 'POST' }),
    pairCode: (phoneNumber: string) =>
      request<PairCodeResponse>('/whatsapp/pair-code', {
        method: 'POST',
        body: { phone_number: phoneNumber },
      }),
    reset: () => request<{ ok: boolean }>('/whatsapp/reset', { method: 'POST' }),
    logout: () => request<{ ok: boolean }>('/whatsapp/logout', { method: 'POST' }),
  },
  aiConfig: {
    get: () => request<AiSettings>('/ai-config'),
    update: (payload: AiSettingsUpdate) =>
      request<AiSettings>('/ai-config', { method: 'PUT', body: payload }),
    detectModels: (apiKey: string) =>
      request<DetectModelsResponse>('/ai-config/detect-models', {
        method: 'POST',
        body: { api_key: apiKey },
      }),
  },
  statuses: {
    list: () => request<StatusSchedule[]>('/statuses'),
    create: (payload: StatusScheduleInput) =>
      request<StatusSchedule>('/statuses', { method: 'POST', body: payload }),
    update: (id: number, payload: Partial<StatusScheduleInput>) =>
      request<StatusSchedule>(`/statuses/${id}`, { method: 'PUT', body: payload }),
    remove: (id: number) => request<{ ok: boolean }>(`/statuses/${id}`, { method: 'DELETE' }),
    postNow: (id: number) =>
      request<{ ok: boolean }>(`/statuses/${id}/post-now`, { method: 'POST' }),
    listPosted: () => request<PostedStatus[]>('/statuses/posted'),
    deletePosted: (waMessageId: string) =>
      request<{ ok: boolean; warning: string | null }>(
        `/statuses/posted/${encodeURIComponent(waMessageId)}`,
        { method: 'DELETE' },
      ),
  },
  groups: {
    list: () => request<WhatsappGroup[]>('/groups'),
    sync: () =>
      request<{ count: number; groups: WhatsappGroup[] }>('/groups/sync', { method: 'POST' }),
    update: (id: number, payload: { is_selected?: boolean; category?: string }) =>
      request<WhatsappGroup>(`/groups/${id}`, { method: 'PATCH', body: payload }),
    listBroadcasts: () => request<GroupBroadcast[]>('/groups/broadcasts'),
    createBroadcast: (payload: GroupBroadcastInput) =>
      request<GroupBroadcast>('/groups/broadcasts', { method: 'POST', body: payload }),
    updateBroadcast: (id: number, payload: Partial<GroupBroadcastInput>) =>
      request<GroupBroadcast>(`/groups/broadcasts/${id}`, { method: 'PUT', body: payload }),
    deleteBroadcast: (id: number) =>
      request<{ ok: boolean }>(`/groups/broadcasts/${id}`, { method: 'DELETE' }),
    sendBroadcastNow: (id: number) =>
      request<{ ok: boolean; triggered: boolean; broadcast_id: number }>(
        `/groups/broadcasts/${id}/send-now`,
        { method: 'POST' },
      ),
  },
  logs: {
    list: (eventType?: ActivityEventType, limit = 50) => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (eventType) params.set('event_type', eventType);
      return request<ActivityLog[]>(`/logs?${params.toString()}`);
    },
    todayStats: () => request<TodayStats>('/logs/stats/today'),
  },
  chats: {
    list: () => request<ChatSummary[]>('/chats'),
    messages: (remoteJid: string, limit = 100) =>
      request<ChatMessage[]>(`/chats/${encodeURIComponent(remoteJid)}/messages?limit=${limit}`),
    exportUrl: (remoteJid: string) => `/api/chats/${encodeURIComponent(remoteJid)}/export`,
  },
  backups: {
    list: () => request<BackupEntry[]>('/backups'),
    create: () => request<BackupEntry>('/backups', { method: 'POST' }),
    downloadUrl: (filename: string) => `/api/backups/${encodeURIComponent(filename)}/download`,
    restore: (filename: string) =>
      request<{ ok: boolean; restored: Record<string, number> }>(
        `/backups/${encodeURIComponent(filename)}/restore`,
        { method: 'POST' },
      ),
    remove: (filename: string) =>
      request<{ ok: boolean }>(`/backups/${encodeURIComponent(filename)}`, { method: 'DELETE' }),
  },
  enquiries: {
    getSettings: () => request<EnquirySettings>('/enquiries/settings'),
    updateSettings: (payload: Partial<EnquirySettings>) =>
      request<EnquirySettings>('/enquiries/settings', { method: 'PUT', body: payload }),
    testSheetsWebhook: () =>
      request<{ ok: boolean }>('/enquiries/settings/test-sheets', { method: 'POST' }),
    listTemplates: () => request<EnquiryTemplate[]>('/enquiries/templates'),
    createTemplate: (payload: {
      template_key: string;
      title: string;
      trigger_description: string;
      message_text: string;
      is_active: boolean;
    }) => request<EnquiryTemplate>('/enquiries/templates', { method: 'POST', body: payload }),
    updateTemplate: (
      key: string,
      payload: {
        title: string;
        trigger_description: string;
        message_text: string;
        is_active: boolean;
      },
    ) =>
      request<EnquiryTemplate>(`/enquiries/templates/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: payload,
      }),
    resetTemplate: (key: string) =>
      request<EnquiryTemplate>(`/enquiries/templates/${encodeURIComponent(key)}/reset`, {
        method: 'POST',
      }),
    deleteTemplate: (key: string) =>
      request<{ ok: boolean }>(`/enquiries/templates/${encodeURIComponent(key)}`, {
        method: 'DELETE',
      }),
    bulkDeleteTemplates: (keys: string[]) =>
      request<{ ok: boolean; deletedCount: number }>('/enquiries/templates/bulk-delete', {
        method: 'POST',
        body: { keys },
      }),
    listLeads: (filters?: { status?: string; priority?: string }) => {
      const params = new URLSearchParams();
      if (filters?.status) params.set('status', filters.status);
      if (filters?.priority) params.set('priority', filters.priority);
      const qs = params.toString();
      return request<EnquiryLead[]>(`/enquiries/leads${qs ? `?${qs}` : ''}`);
    },
    updateLead: (
      leadId: string,
      payload: { lead_status?: string; priority?: string; meeting_status?: string },
    ) =>
      request<EnquiryLead>(`/enquiries/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        body: payload,
      }),
    deleteLead: (leadId: string) =>
      request<{ ok: boolean }>(`/enquiries/leads/${encodeURIComponent(leadId)}`, {
        method: 'DELETE',
      }),
    bulkDeleteLeads: (leadIds: string[]) =>
      request<{ ok: boolean; deletedCount: number }>('/enquiries/leads/bulk-delete', {
        method: 'POST',
        body: { leadIds },
      }),
    exportCsvUrl: () => '/api/enquiries/leads/export.csv',
    listQueue: () => request<PersonalCallbackItem[]>('/enquiries/queue'),
    updateQueueItem: (id: number, status: 'pending' | 'completed') =>
      request<PersonalCallbackItem>(`/enquiries/queue/${id}`, {
        method: 'PATCH',
        body: { status },
      }),
    deleteQueueItem: (id: number) =>
      request<{ ok: boolean }>(`/enquiries/queue/${id}`, {
        method: 'DELETE',
      }),
    bulkDeleteQueue: (ids: number[]) =>
      request<{ ok: boolean; deletedCount: number }>('/enquiries/queue/bulk-delete', {
        method: 'POST',
        body: { ids },
      }),
  },
};
