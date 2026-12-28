-- Create separate databases for Evolution API, n8n, and the App
CREATE DATABASE evolution;
CREATE DATABASE n8n;
CREATE DATABASE app;

\c app;

-- 0. Dashboard Users (for JWT session auth)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. AI Auto-Reply Settings (single-row config with id = 1)
CREATE TABLE IF NOT EXISTS ai_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    master_paused BOOLEAN NOT NULL DEFAULT FALSE,
    system_prompt TEXT NOT NULL DEFAULT 'You are the polite, professional WhatsApp assistant for CA Tarannum Khatri (B.Com., CA; CPA) at Tarannum Y Khatri & Associates. Write clear, helpful, well-structured WhatsApp replies. When asked about services offered, list our 9 core services cleanly and ask which one they need. For service or pricing questions, give a concise, complete answer (3-6 lines) and ask 1-2 relevant follow-up questions to understand their scope. IMPORTANT RULES: 1) Only share the TidyCal booking link and ₹15,000 fee when the user specifically asks for a call, meeting, or consultation—never add it to normal replies. 2) Do NOT repeat warnings about PAN/Aadhaar/passwords in normal replies—only mention it if the user starts sharing sensitive IDs or documents. 3) If the user sends a document/attachment, thank them and let them know the team will review it within 1 business day.',
    knowledge_base TEXT NOT NULL DEFAULT 'Firm: Tarannum Y Khatri & Associates
Principal: CA Tarannum Khatri (B.Com., CA; CPA Advisory)
Contact Emails: ca.tarannum.1@gmail.com | tarannum@finsprout.com
Response SLA: Within 12 hours for enquiries; within 1 business day for document reviews.

Services Offered (9 Core Areas):
1. Income Tax: Individual Income Tax Return Filing (name, tax year, country of tax residence, New/Revised), Business Income Tax Return Filing (business name, entity type & country, tax year), Income Tax Notice Assistance (notice type, received date & response deadline).
2. GST: GST Return Filing (business name, pending returns/periods), GST Refund (category, approx amount, application status), GST Notice Assistance (notice type, received date & deadline).
3. Business Registration: Company Formation, LLC Formation, OPC Formation, HUF Formation (proposed name & nature, number of owners/members, city & state).
4. GST Registration: Collect business/location requirement and confirm team will review and revert.
5. US Company Registration: Preferred US state, LLC vs C Corporation, proposed business name & nature, owners residency.
6. US Company Audit: Entity type (LLC / C Corporation), US registered state, approximate annual turnover, audit purpose (Statutory/Compliance, Bank/Loan, Investor, Internal Management, Other).
7. US Tax Filing: Individual (US resident/non-resident, tax year) or LLC / Corporate (company name & state, nature of business, last year turnover, tax year).
8. Loan & Business Funding: Legal form (Proprietorship/LLP/Company/Partnership/Other), annual turnover, GST registered (Yes/No), availability of last 2 years financials & GST records, loan amount required, running loans (Yes/No & outstanding amount if Yes).
9. Other Services: Ask client to describe their exact requirement.

Consultation & Pricing Policy:
- Paid Consultation: ₹15,000 (30 minutes paid consultation for tax matters discussion).
- Booking & Payment URL: https://tidycal.com/tykhatri1/paid-consultation
- Professional Fees: Depend on the nature and scope of work. Collect the client''s requirements first and let them know the team will review and revert with applicable professional fees.
- Privacy Rule: Do not request PAN, Aadhaar, bank credentials, or passwords in WhatsApp chat.',
    ai_provider TEXT NOT NULL DEFAULT 'openai',
    ai_api_key TEXT NOT NULL DEFAULT '',
    model_name TEXT NOT NULL DEFAULT 'gpt-4o-mini',
    reply_in_groups BOOLEAN NOT NULL DEFAULT FALSE,
    cooldown_seconds INTEGER NOT NULL DEFAULT 10,
    business_hours_only BOOLEAN NOT NULL DEFAULT FALSE,
    business_start TIME NOT NULL DEFAULT '09:00:00',
    business_end TIME NOT NULL DEFAULT '18:00:00',
    off_hours_message TEXT NOT NULL DEFAULT 'Thanks for reaching out! Our team is currently offline (Mon-Fri 09:00-18:00). We will get back to you as soon as we open.',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ai_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Per-sender cooldowns & conversation memory for AI Auto-Reply (scoped by owner_jid)
CREATE TABLE IF NOT EXISTS sender_cooldowns (
    sender_jid TEXT PRIMARY KEY,
    owner_jid TEXT,
    last_replied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_memory (
    id BIGSERIAL PRIMARY KEY,
    owner_jid TEXT,
    sender_jid TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conv_memory_sender_created
    ON conversation_memory (owner_jid, sender_jid, created_at DESC);

-- 3. Time-Based Company Status Schedules
CREATE TABLE IF NOT EXISTS status_schedules (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'text' CHECK (content_type IN ('text', 'image', 'video')),
    message_text TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'text' CHECK (media_type IN ('text', 'image', 'video')),
    media_url TEXT,
    bg_color TEXT NOT NULL DEFAULT '#1E293B',
    scheduled_time TIME NOT NULL,
    scheduled_times TEXT[] NOT NULL DEFAULT '{"09:00"}',
    days_of_week INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5}', -- 0=Sun .. 6=Sat
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_posted_at TIMESTAMPTZ,
    last_slot_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO status_schedules (title, content_type, message_text, bg_color, scheduled_time, days_of_week, is_active)
VALUES
    ('Morning Operations Open', 'text', 'Good morning! Our operations & support desk is now OPEN (09:00 - 18:00). Message us anytime!', '#0F766E', '09:00:00', '{1,2,3,4,5}', FALSE),
    ('Midday Dispatch Cutoff', 'text', 'Reminder: Same-day order processing cutoff is at 14:00. Place your requests early!', '#1D4ED8', '13:00:00', '{1,2,3,4,5}', FALSE),
    ('Evening Closing Notice', 'text', 'Our live desk is now closed for the day. Leave a message and our AI assistant or team will assist you!', '#334155', '18:00:00', '{1,2,3,4,5}', FALSE);

-- 4. Synced WhatsApp Groups (scoped by owner_jid)
CREATE TABLE IF NOT EXISTS whatsapp_groups (
    id SERIAL PRIMARY KEY,
    owner_jid TEXT,
    jid TEXT NOT NULL,
    name TEXT NOT NULL,
    subject_owner TEXT,
    participant_count INTEGER DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'general',
    is_selected BOOLEAN NOT NULL DEFAULT FALSE,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_jid, jid)
);

-- 5. Group Information Broadcasts (Scheduled or One-Off, scoped by owner_jid)
CREATE TABLE IF NOT EXISTS group_broadcasts (
    id SERIAL PRIMARY KEY,
    owner_jid TEXT,
    title TEXT NOT NULL,
    message_text TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'text' CHECK (media_type IN ('text', 'image', 'video')),
    media_url TEXT,
    target_group_jids JSONB NOT NULL DEFAULT '[]'::jsonb,
    schedule_cron TEXT,
    scheduled_times TEXT[] NOT NULL DEFAULT '{}',
    days_of_week INTEGER[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    next_run_at TIMESTAMPTZ,
    last_run_at TIMESTAMPTZ,
    last_slot_key TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'processing', 'sent', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Unified Activity Logs (scoped by owner_jid)
CREATE TABLE IF NOT EXISTS activity_logs (
    id BIGSERIAL PRIMARY KEY,
    owner_jid TEXT,
    event_type TEXT NOT NULL CHECK (event_type IN ('ai_reply', 'status_post', 'group_share', 'enquiry', 'system', 'error')),
    recipient TEXT,
    payload_summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed', 'skipped')),
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_owner_created
    ON activity_logs (owner_jid, created_at DESC);

-- 7. Enquiry Automation Settings (single-row config with id = 1)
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

-- 8. Enquiry Message Templates (M01-M13 + custom dashboard templates)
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

-- 9. Enquiry Leads (18 Lead Data Fields + conversation state machine)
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

-- 10. 30-Minute Debounced Document Attachment Batches (metadata only)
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

-- 11. Personal Response Queue (12-hour SLA for 'Talk to me directly')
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
