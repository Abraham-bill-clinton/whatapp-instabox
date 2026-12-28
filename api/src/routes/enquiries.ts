import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { config } from '../config.js';
import { logActivity, query } from '../db.js';
import { evolutionClient } from '../evolution.js';
import { getActiveWhatsappDevice } from '../whatsappState.js';
import {
  getEnquirySettings,
  handleInboundEnquiry,
  handleTidyCalWebhook,
  runScheduledTicks,
  type EnquiryLeadRow,
  type EnquiryMode,
} from '../enquiry/engine.js';
import { DEFAULT_ENQUIRY_TEMPLATES } from '../enquiry/templates.js';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireInternalToken(req: Request, res: Response, next: NextFunction): void {
  const token = String(req.headers['x-api-token'] ?? '');
  if (!token || !config.adminToken || !safeEqual(token, config.adminToken)) {
    res.status(401).json({ error: 'Invalid internal API token' });
    return;
  }
  next();
}

export const internalEnquiryRouter = Router();
internalEnquiryRouter.use(requireInternalToken);

internalEnquiryRouter.post('/inbound', async (req, res) => {
  const ownerJid = String(req.body?.ownerJid ?? '');
  const senderJid = String(req.body?.senderJid ?? '');
  const pushName = String(req.body?.pushName ?? 'Customer');
  const text = String(req.body?.text ?? '');
  const attachment = req.body?.attachment ?? null;

  if (!senderJid) {
    res.status(400).json({ error: 'senderJid is required' });
    return;
  }

  try {
    const result = await handleInboundEnquiry({
      ownerJid,
      senderJid,
      pushName,
      text,
      attachment,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Enquiry processing failed',
    });
  }
});

internalEnquiryRouter.post('/tick', async (_req, res) => {
  try {
    const result = await runScheduledTicks();
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Scheduled tick failed',
    });
  }
});

export const tidycalWebhookRouter = Router();

tidycalWebhookRouter.post('/', async (req, res) => {
  try {
    const settings = await getEnquirySettings();
    const expectedSecret = settings.tidycal_webhook_secret.trim();
    if (expectedSecret) {
      const provided = String(
        req.query.token ??
          req.headers['x-tidycal-token'] ??
          req.headers['x-webhook-secret'] ??
          '',
      ).trim();
      if (!provided || !safeEqual(provided, expectedSecret)) {
        res.status(401).json({ error: 'Invalid TidyCal webhook secret' });
        return;
      }
    }

    const result = await handleTidyCalWebhook((req.body ?? {}) as Record<string, unknown>);
    if (result.whatsappNumber && result.confirmationText) {
      const digits = result.whatsappNumber.replace(/[^\d]/g, '');
      if (digits) {
        await evolutionClient.sendText(digits, result.confirmationText).catch(() => {});
      }
    }
    if (result.ownerWhatsapp && result.ownerAlertText) {
      const ownerDigits = result.ownerWhatsapp.replace(/[^\d]/g, '');
      if (ownerDigits) {
        await evolutionClient.sendText(ownerDigits, result.ownerAlertText).catch(() => {});
      }
    }
    res.json({ ok: true, updatedLeadId: result.updatedLeadId });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'TidyCal webhook failed',
    });
  }
});

export const enquiriesRouter = Router();

enquiriesRouter.get('/settings', async (_req, res) => {
  try {
    const settings = await getEnquirySettings();
    res.json(settings);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load enquiry settings',
    });
  }
});

enquiriesRouter.put('/settings', async (req, res) => {
  const allowedModes: EnquiryMode[] = ['hybrid', 'strict_enquiry', 'ai_only'];
  const mode = allowedModes.includes(req.body?.mode) ? (req.body.mode as EnquiryMode) : 'hybrid';
  const ownerName = String(req.body?.owner_name ?? 'Tarannum Khatri').trim();
  const ownerWhatsapp = String(req.body?.owner_whatsapp ?? '').trim();
  const consultationFee = String(
    req.body?.consultation_fee ?? '₹15,000 for 20 minutes',
  ).trim();
  const tidycalUrl = String(
    req.body?.tidycal_url ?? 'https://tidycal.com/tykhatri1/paid-consultation',
  ).trim();
  const tidycalWebhookSecret = String(req.body?.tidycal_webhook_secret ?? '').trim();
  const googleSheetsWebhookUrl = String(req.body?.google_sheets_webhook_url ?? '').trim();
  const reminderEnabled = req.body?.reminder_enabled !== false;
  const docDebounceMinutes = Math.min(Math.max(Number(req.body?.doc_debounce_minutes ?? 30), 1), 120);
  const slaHours = Math.min(Math.max(Number(req.body?.sla_hours ?? 12), 1), 72);

  try {
    const updated = await query(
      `UPDATE enquiry_settings
       SET mode = $1,
           owner_name = $2,
           owner_whatsapp = $3,
           consultation_fee = $4,
           tidycal_url = $5,
           tidycal_webhook_secret = $6,
           google_sheets_webhook_url = $7,
           reminder_enabled = $8,
           doc_debounce_minutes = $9,
           sla_hours = $10,
           updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [
        mode,
        ownerName,
        ownerWhatsapp,
        consultationFee,
        tidycalUrl,
        tidycalWebhookSecret,
        googleSheetsWebhookUrl,
        reminderEnabled,
        docDebounceMinutes,
        slaHours,
      ],
    );
    await logActivity({
      eventType: 'enquiry',
      payloadSummary: `Updated Enquiry Flow settings (mode: ${mode})`,
    });
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save enquiry settings',
    });
  }
});

enquiriesRouter.post('/settings/test-sheets', async (_req, res) => {
  try {
    const settings = await getEnquirySettings();
    if (!settings.google_sheets_webhook_url.trim()) {
      res.status(400).json({ error: 'Configure a Google Sheets Webhook URL first' });
      return;
    }
    const response = await fetch(settings.google_sheets_webhook_url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'test_connection',
        lead_id: 'ENQ-TEST0001',
        whatsapp_number: '+919999999999',
        contact_name: 'Test Lead',
        selected_service: 'Income Tax',
        lead_status: 'New',
        priority: 'Normal',
        sent_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      res.status(502).json({ error: `Webhook returned HTTP ${response.status}` });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Google Sheets webhook test failed',
    });
  }
});

enquiriesRouter.get('/templates', async (_req, res) => {
  try {
    const result = await query(
      `SELECT id, template_key, title, trigger_description, message_text, is_active, is_system, updated_at
       FROM enquiry_templates
       ORDER BY is_system DESC, template_key ASC`,
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load templates',
    });
  }
});

enquiriesRouter.post('/templates', async (req, res) => {
  const key = String(req.body?.template_key ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
  const title = String(req.body?.title ?? '').trim();
  const triggerDescription = String(req.body?.trigger_description ?? '').trim();
  const messageText = String(req.body?.message_text ?? '').trim();
  const isActive = req.body?.is_active !== false;

  if (!key || !title || !messageText) {
    res.status(400).json({ error: 'template_key, title, and message_text are required' });
    return;
  }

  try {
    const inserted = await query(
      `INSERT INTO enquiry_templates (template_key, title, trigger_description, message_text, is_active, is_system)
       VALUES ($1, $2, $3, $4, $5, FALSE)
       RETURNING *`,
      [key, title, triggerDescription, messageText, isActive],
    );
    res.status(201).json(inserted.rows[0]);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to create template',
    });
  }
});

enquiriesRouter.put('/templates/:key', async (req, res) => {
  const key = String(req.params.key ?? '').trim();
  const title = String(req.body?.title ?? '').trim();
  const triggerDescription = String(req.body?.trigger_description ?? '').trim();
  const messageText = String(req.body?.message_text ?? '').trim();
  const isActive = req.body?.is_active !== false;

  if (!title || !messageText) {
    res.status(400).json({ error: 'title and message_text are required' });
    return;
  }

  try {
    const updated = await query(
      `UPDATE enquiry_templates
       SET title = $1,
           trigger_description = $2,
           message_text = $3,
           is_active = $4,
           updated_at = NOW()
       WHERE template_key = $5
       RETURNING *`,
      [title, triggerDescription, messageText, isActive, key],
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update template',
    });
  }
});

enquiriesRouter.post('/templates/:key/reset', async (req, res) => {
  const key = String(req.params.key ?? '').trim();
  const def = DEFAULT_ENQUIRY_TEMPLATES.find((t) => t.template_key === key);
  if (!def) {
    res.status(404).json({ error: 'No built-in default exists for this template key' });
    return;
  }

  try {
    const updated = await query(
      `UPDATE enquiry_templates
       SET title = $1, trigger_description = $2, message_text = $3, is_active = TRUE, updated_at = NOW()
       WHERE template_key = $4
       RETURNING *`,
      [def.title, def.trigger_description, def.message_text, key],
    );
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to reset template',
    });
  }
});

enquiriesRouter.delete('/templates/:key', async (req, res) => {
  const key = String(req.params.key ?? '').trim();
  try {
    const deleted = await query(
      `DELETE FROM enquiry_templates WHERE template_key = $1 RETURNING id`,
      [key],
    );
    if (!deleted.rows[0]) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to delete template',
    });
  }
});

enquiriesRouter.post('/templates/bulk-delete', async (req, res) => {
  const keys = Array.isArray(req.body?.keys)
    ? req.body.keys.map((k: unknown) => String(k).trim()).filter(Boolean)
    : [];
  if (keys.length === 0) {
    res.status(400).json({ error: 'keys array is required' });
    return;
  }
  try {
    const deleted = await query(
      `DELETE FROM enquiry_templates WHERE template_key = ANY($1::text[]) RETURNING template_key`,
      [keys],
    );
    res.json({ ok: true, deletedCount: deleted.rowCount ?? 0 });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to bulk delete templates',
    });
  }
});

enquiriesRouter.get('/leads', async (req, res) => {
  try {
    const device = await getActiveWhatsappDevice();
    const statusFilter = String(req.query.status ?? '').trim();
    const priorityFilter = String(req.query.priority ?? '').trim();

    const result = await query<EnquiryLeadRow>(
      `SELECT *
       FROM enquiry_leads
       WHERE ($1 = '' OR owner_jid = $1 OR owner_jid IS NULL)
         AND ($2 = '' OR lead_status = $2)
         AND ($3 = '' OR priority = $3)
       ORDER BY
         CASE WHEN priority = 'Urgent' THEN 0 ELSE 1 END,
         updated_at DESC
       LIMIT 500`,
      [device.connected && device.ownerJid ? device.ownerJid : '', statusFilter, priorityFilter],
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load enquiry leads',
    });
  }
});

enquiriesRouter.patch('/leads/:leadId', async (req, res) => {
  const leadId = String(req.params.leadId ?? '').trim();
  const leadStatus = req.body?.lead_status ? String(req.body.lead_status).trim() : null;
  const priority = req.body?.priority ? String(req.body.priority).trim() : null;
  const meetingStatus = req.body?.meeting_status ? String(req.body.meeting_status).trim() : null;

  try {
    const updated = await query<EnquiryLeadRow>(
      `UPDATE enquiry_leads
       SET lead_status = COALESCE($1, lead_status),
           priority = COALESCE($2, priority),
           meeting_status = COALESCE($3, meeting_status),
           updated_at = NOW()
       WHERE lead_id = $4
       RETURNING *`,
      [leadStatus, priority, meetingStatus, leadId],
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update lead',
    });
  }
});

enquiriesRouter.delete('/leads/:leadId', async (req, res) => {
  const leadId = String(req.params.leadId ?? '').trim();
  try {
    const deleted = await query(
      `DELETE FROM enquiry_leads WHERE lead_id = $1 RETURNING id`,
      [leadId],
    );
    if (!deleted.rows[0]) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to delete lead',
    });
  }
});

enquiriesRouter.post('/leads/bulk-delete', async (req, res) => {
  const leadIds = Array.isArray(req.body?.leadIds)
    ? req.body.leadIds.map((id: unknown) => String(id).trim()).filter(Boolean)
    : [];
  if (leadIds.length === 0) {
    res.status(400).json({ error: 'leadIds array is required' });
    return;
  }
  try {
    const deleted = await query(
      `DELETE FROM enquiry_leads WHERE lead_id = ANY($1::text[]) RETURNING lead_id`,
      [leadIds],
    );
    res.json({ ok: true, deletedCount: deleted.rowCount ?? 0 });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to bulk delete leads',
    });
  }
});

function csvCell(val: unknown): string {
  const raw = typeof val === 'string' ? val : JSON.stringify(val ?? '');
  return `"${raw.replace(/"/g, '""')}"`;
}

enquiriesRouter.get('/leads/export.csv', async (_req, res) => {
  try {
    const result = await query<EnquiryLeadRow>(
      'SELECT * FROM enquiry_leads ORDER BY updated_at DESC LIMIT 1000',
    );
    const headers = [
      'lead_id',
      'whatsapp_number',
      'contact_name',
      'selected_service',
      'sub_service',
      'lead_status',
      'priority',
      'pricing_requested',
      'meeting_status',
      'document_received',
      'direct_response_requested',
      'reminder_sent',
      'answers_json',
      'enquiry_created_at',
      'last_message_at',
    ];
    const rows = result.rows.map((r) =>
      [
        r.lead_id,
        r.whatsapp_number,
        r.contact_name,
        r.selected_service ?? '',
        r.sub_service ?? '',
        r.lead_status,
        r.priority,
        r.pricing_requested ? 'Yes' : 'No',
        r.meeting_status,
        r.document_received ? 'Yes' : 'No',
        r.direct_response_requested ? 'Yes' : 'No',
        r.reminder_sent ? 'Yes' : 'No',
        r.answers_json,
        r.enquiry_created_at,
        r.last_message_at,
      ]
        .map(csvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="enquiry-leads.csv"');
    res.send(csv);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to export leads CSV',
    });
  }
});

enquiriesRouter.get('/queue', async (_req, res) => {
  try {
    const result = await query(
      `SELECT * FROM personal_callback_queue
       ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, due_at ASC
       LIMIT 200`,
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load callback queue',
    });
  }
});

enquiriesRouter.patch('/queue/:id', async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status === 'completed' ? 'completed' : 'pending';
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid queue id' });
    return;
  }
  try {
    const updated = await query(
      `UPDATE personal_callback_queue SET status = $1 WHERE id = $2 RETURNING *`,
      [status, id],
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: 'Queue item not found' });
      return;
    }
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update callback queue',
    });
  }
});

enquiriesRouter.delete('/queue/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid queue id' });
    return;
  }
  try {
    const deleted = await query(
      `DELETE FROM personal_callback_queue WHERE id = $1 RETURNING id`,
      [id],
    );
    if (!deleted.rows[0]) {
      res.status(404).json({ error: 'Queue item not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to delete queue item',
    });
  }
});

enquiriesRouter.post('/queue/bulk-delete', async (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map((v: unknown) => Number(v)).filter((n: number) => Number.isFinite(n))
    : [];
  if (ids.length === 0) {
    res.status(400).json({ error: 'ids array is required' });
    return;
  }
  try {
    const deleted = await query(
      `DELETE FROM personal_callback_queue WHERE id = ANY($1::bigint[]) RETURNING id`,
      [ids],
    );
    res.json({ ok: true, deletedCount: deleted.rowCount ?? 0 });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to bulk delete queue items',
    });
  }
});
