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
    system_prompt TEXT NOT NULL DEFAULT 'You are a helpful, concise WhatsApp assistant for our company. Answer customer questions politely using the provided company knowledge base. If you are unsure, let them know a human agent will follow up.',
    knowledge_base TEXT NOT NULL DEFAULT 'Company Hours: Monday-Friday 09:00-18:00. Support Email: support@example.com.',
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
    event_type TEXT NOT NULL CHECK (event_type IN ('ai_reply', 'status_post', 'group_share', 'system', 'error')),
    recipient TEXT,
    payload_summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed', 'skipped')),
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_owner_created
    ON activity_logs (owner_jid, created_at DESC);
