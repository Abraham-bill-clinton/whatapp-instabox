import { pool } from '../db.js';
import { DEFAULT_ENQUIRY_TEMPLATES } from './templates.js';

export async function ensureEnquirySchema(): Promise<void> {
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'activity_logs_event_type_check'
      ) THEN
        ALTER TABLE activity_logs DROP CONSTRAINT activity_logs_event_type_check;
      END IF;
      ALTER TABLE activity_logs
        ADD CONSTRAINT activity_logs_event_type_check
        CHECK (event_type IN ('ai_reply', 'status_post', 'group_share', 'enquiry', 'system', 'error'));
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END $$;

    CREATE TABLE IF NOT EXISTS enquiry_settings (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      mode TEXT NOT NULL DEFAULT 'ai_only' CHECK (mode IN ('hybrid', 'strict_enquiry', 'ai_only')),
      owner_name TEXT NOT NULL DEFAULT 'Tarannum Khatri',
      owner_whatsapp TEXT NOT NULL DEFAULT '',
      consultation_fee TEXT NOT NULL DEFAULT '₹15,000 for 20 minutes',
      tidycal_url TEXT NOT NULL DEFAULT 'https://tidycal.com/tykhatri1/paid-consultation',
      tidycal_webhook_secret TEXT NOT NULL DEFAULT '',
      google_sheets_webhook_url TEXT NOT NULL DEFAULT '',
      reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      doc_debounce_minutes INTEGER NOT NULL DEFAULT 30,
      sla_hours INTEGER NOT NULL DEFAULT 12,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    INSERT INTO enquiry_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS enquiry_templates (
      id SERIAL PRIMARY KEY,
      template_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      trigger_description TEXT NOT NULL DEFAULT '',
      message_text TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      is_system BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS enquiry_leads (
      id BIGSERIAL PRIMARY KEY,
      lead_id TEXT NOT NULL UNIQUE,
      owner_jid TEXT,
      whatsapp_number TEXT NOT NULL,
      contact_name TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'awaiting_intent',
      selected_service TEXT,
      sub_service TEXT,
      current_question_id TEXT,
      answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      lead_status TEXT NOT NULL DEFAULT 'New',
      priority TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Normal', 'Urgent')),
      pricing_requested BOOLEAN NOT NULL DEFAULT FALSE,
      meeting_status TEXT NOT NULL DEFAULT 'Not requested',
      document_received BOOLEAN NOT NULL DEFAULT FALSE,
      document_review_due_at TIMESTAMPTZ,
      direct_response_requested BOOLEAN NOT NULL DEFAULT FALSE,
      direct_response_due_at TIMESTAMPTZ,
      last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
      initial_ack_sent BOOLEAN NOT NULL DEFAULT FALSE,
      enquiry_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_enquiry_leads_owner_phone
      ON enquiry_leads (owner_jid, whatsapp_number, updated_at DESC);

    CREATE TABLE IF NOT EXISTS enquiry_document_batches (
      id BIGSERIAL PRIMARY KEY,
      owner_jid TEXT,
      whatsapp_number TEXT NOT NULL,
      lead_id TEXT,
      file_count INTEGER NOT NULL DEFAULT 1,
      metadata_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      ack_sent BOOLEAN NOT NULL DEFAULT FALSE,
      flush_after TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS personal_callback_queue (
      id BIGSERIAL PRIMARY KEY,
      owner_jid TEXT,
      whatsapp_number TEXT NOT NULL,
      contact_name TEXT NOT NULL DEFAULT '',
      lead_id TEXT,
      reason TEXT NOT NULL DEFAULT 'Direct conversation requested',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
      due_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  for (const tpl of DEFAULT_ENQUIRY_TEMPLATES) {
    await pool.query(
      `INSERT INTO enquiry_templates (template_key, title, trigger_description, message_text, is_active, is_system)
       VALUES ($1, $2, $3, $4, TRUE, TRUE)
       ON CONFLICT (template_key) DO NOTHING`,
      [tpl.template_key, tpl.title, tpl.trigger_description, tpl.message_text],
    );
  }
}
