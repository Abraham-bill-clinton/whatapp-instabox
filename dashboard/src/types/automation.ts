export type NavTab = 'overview' | 'ai' | 'enquiries' | 'statuses' | 'groups' | 'chats' | 'backups';

export type AuthUser = {
  id: number;
  email: string;
  role: string;
};

export type WhatsappConnectionState = {
  connected: boolean;
  state: string;
  ownerJid: string | null;
  profileName: string | null;
  error?: string;
};

export type QrConnectResponse = {
  base64?: string;
  code?: string;
  pairingCode?: string;
  connected?: boolean;
  ownerJid?: string | null;
  count?: number;
};

export type PairCodeResponse = {
  pairingCode: string;
};

export type AiProvider = 'openai' | 'anthropic' | 'gemini';

export type AiSettings = {
  id: number;
  enabled: boolean;
  master_paused: boolean;
  system_prompt: string;
  knowledge_base: string;
  ai_provider: AiProvider;
  has_api_key: boolean;
  ai_api_key_masked: string;
  model_name: string;
  reply_in_groups: boolean;
  cooldown_seconds: number;
  updated_at: string;
};

export type AiSettingsUpdate = Partial<
  Omit<AiSettings, 'id' | 'updated_at' | 'has_api_key' | 'ai_api_key_masked'> & {
    ai_api_key?: string;
  }
>;

export type DetectModelsResponse = {
  provider: AiProvider;
  valid: boolean;
  models: string[];
  error?: string;
};

export type StatusContentType = 'text' | 'image' | 'video';
export type BroadcastMediaType = 'text' | 'image' | 'video';

export type StatusSchedule = {
  id: number;
  title: string;
  content_type: StatusContentType;
  message_text: string;
  media_url: string | null;
  bg_color: string;
  scheduled_time: string;
  scheduled_times: string[];
  days_of_week: number[];
  timezone: string;
  is_active: boolean;
  last_posted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type StatusScheduleInput = {
  title: string;
  content_type: StatusContentType;
  message_text: string;
  media_url: string | null;
  bg_color: string;
  scheduled_times: string[];
  days_of_week: number[];
  timezone: string;
  is_active: boolean;
};

export type PostedStatus = {
  record_id: string;
  wa_message_id: string;
  message_type: string;
  content_text: string;
  media_url: string | null;
  posted_at: string;
  delivery_status: string;
  view_count: number;
  viewers: string[];
};

export type WhatsappGroup = {
  id: number;
  owner_jid: string | null;
  jid: string;
  name: string;
  subject_owner: string | null;
  participant_count: number;
  category: string;
  is_selected: boolean;
  synced_at: string;
};

export type BroadcastStatus = 'draft' | 'scheduled' | 'processing' | 'sent' | 'failed';

export type GroupBroadcast = {
  id: number;
  owner_jid: string | null;
  title: string;
  message_text: string;
  media_type: BroadcastMediaType;
  media_url: string | null;
  target_group_jids: string[];
  schedule_cron: string | null;
  scheduled_times: string[];
  days_of_week: number[];
  timezone: string;
  is_active: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
  status: BroadcastStatus;
  created_at: string;
  updated_at: string;
};

export type GroupBroadcastInput = {
  title: string;
  message_text: string;
  media_type: BroadcastMediaType;
  media_url: string | null;
  target_group_jids: string[];
  scheduled_times: string[];
  days_of_week: number[];
  timezone: string;
  is_active: boolean;
  next_run_at: string | null;
  status: 'draft' | 'scheduled';
};

export type ActivityEventType = 'ai_reply' | 'status_post' | 'group_share' | 'system' | 'error';
export type ActivityStatus = 'success' | 'failed' | 'skipped';

export type ActivityLog = {
  id: number;
  owner_jid: string | null;
  event_type: ActivityEventType;
  recipient: string | null;
  payload_summary: string;
  status: ActivityStatus;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type TodayStats = {
  ai_replies_today: string;
  statuses_today: string;
  group_shares_today: string;
  errors_today: string;
};

export type ChatSummary = {
  remote_jid: string;
  phone_number: string | null;
  display_name: string;
  is_group: boolean;
  last_message: string;
  last_message_at: string;
  message_count: number;
};

export type ChatMessage = {
  id: string;
  wa_message_id: string;
  from_me: boolean;
  push_name: string;
  message_type: string;
  text_content: string;
  media_url: string | null;
  sent_at: string;
  is_ai_reply: boolean;
};

export type BackupCounts = {
  ai_settings: number;
  status_schedules: number;
  whatsapp_groups: number;
  group_broadcasts: number;
  conversation_memory: number;
  activity_logs: number;
  n8n_workflows: number;
};

export type BackupEntry = {
  filename: string;
  size_bytes: number;
  created_at: string;
  counts: BackupCounts;
};

export type EnquiryMode = 'hybrid' | 'strict_enquiry' | 'ai_only';

export type EnquirySettings = {
  id: number;
  mode: EnquiryMode;
  owner_name: string;
  owner_whatsapp: string;
  consultation_fee: string;
  tidycal_url: string;
  tidycal_webhook_secret: string;
  google_sheets_webhook_url: string;
  reminder_enabled: boolean;
  doc_debounce_minutes: number;
  sla_hours: number;
};

export type EnquiryTemplate = {
  id: number;
  template_key: string;
  title: string;
  trigger_description: string;
  message_text: string;
  is_active: boolean;
  is_system: boolean;
  updated_at: string;
};

export type EnquiryLead = {
  id: number;
  lead_id: string;
  owner_jid: string | null;
  whatsapp_number: string;
  contact_name: string;
  state: string;
  selected_service: string | null;
  sub_service: string | null;
  current_question_id: string | null;
  answers_json: Record<string, string>;
  lead_status: string;
  priority: 'Normal' | 'Urgent';
  pricing_requested: boolean;
  meeting_status: string;
  document_received: boolean;
  document_review_due_at: string | null;
  direct_response_requested: boolean;
  direct_response_due_at: string | null;
  last_message_at: string;
  reminder_sent: boolean;
  initial_ack_sent: boolean;
  enquiry_created_at: string;
  updated_at: string;
};

export type PersonalCallbackItem = {
  id: number;
  owner_jid: string | null;
  whatsapp_number: string;
  contact_name: string;
  lead_id: string | null;
  reason: string;
  status: 'pending' | 'completed';
  due_at: string;
  created_at: string;
};
