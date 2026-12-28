import crypto from 'node:crypto';
import { logActivity, query } from '../db.js';
import {
  findNextQuestion,
  getQuestionById,
  matchQuestionOption,
  matchServiceFromMenu,
  SERVICE_CATALOG,
} from './questionTree.js';
import {
  DEFAULT_ENQUIRY_TEMPLATES,
  detectGlobalIntent,
  interpolateTemplate,
  redactSensitiveText,
} from './templates.js';

export type EnquiryMode = 'hybrid' | 'strict_enquiry' | 'ai_only';

export type EnquirySettingsRow = {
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

export type EnquiryLeadRow = {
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

export type InboundAttachment = {
  mediaType: string;
  fileName?: string;
  mimeType?: string;
};

export type InboundEnquiryInput = {
  ownerJid: string;
  senderJid: string;
  pushName: string;
  text: string;
  attachment?: InboundAttachment | null;
};

export type InboundEnquiryResult = {
  action: 'reply' | 'ai_fallback' | 'noop';
  replyText?: string;
  ownerAlertText?: string;
  ownerWhatsapp?: string;
  leadId?: string;
  state?: string;
};

function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  let remaining = days;
  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) {
      remaining--;
    }
  }
  return result;
}

export function normalizeWhatsappNumber(senderJid: string): string {
  const base = senderJid.split('@')[0]?.trim() ?? '';
  if (!base) return senderJid;
  return base.startsWith('+') ? base : `+${base}`;
}

export async function getEnquirySettings(): Promise<EnquirySettingsRow> {
  const res = await query<EnquirySettingsRow>('SELECT * FROM enquiry_settings WHERE id = 1');
  if (res.rows[0]) return res.rows[0];
  return {
    id: 1,
    mode: 'ai_only',
    owner_name: 'Tarannum Khatri',
    owner_whatsapp: '',
    consultation_fee: '₹15,000 for 20 minutes',
    tidycal_url: 'https://tidycal.com/tykhatri1/paid-consultation',
    tidycal_webhook_secret: '',
    google_sheets_webhook_url: '',
    reminder_enabled: true,
    doc_debounce_minutes: 30,
    sla_hours: 12,
  };
}

export async function getTemplateMap(settings: EnquirySettingsRow): Promise<Record<string, string>> {
  const res = await query<{ template_key: string; message_text: string; is_active: boolean }>(
    'SELECT template_key, message_text, is_active FROM enquiry_templates',
  );
  const map: Record<string, string> = {};
  for (const tpl of DEFAULT_ENQUIRY_TEMPLATES) {
    map[tpl.template_key] = tpl.message_text;
  }
  for (const row of res.rows) {
    if (row.is_active) {
      map[row.template_key] = row.message_text;
    }
  }
  const vars = {
    consultation_fee: settings.consultation_fee,
    tidycal_url: settings.tidycal_url,
    sla_hours: settings.sla_hours,
  };
  for (const key of Object.keys(map)) {
    const val = map[key];
    if (val) {
      map[key] = interpolateTemplate(val, vars);
    }
  }
  return map;
}

export async function syncLeadToGoogleSheets(
  settings: EnquirySettingsRow,
  lead: EnquiryLeadRow,
  event: string,
): Promise<void> {
  const url = settings.google_sheets_webhook_url.trim();
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event,
        lead_id: lead.lead_id,
        whatsapp_number: lead.whatsapp_number,
        contact_name: lead.contact_name,
        selected_service: lead.selected_service,
        sub_service: lead.sub_service,
        current_question_id: lead.current_question_id,
        answers_json: lead.answers_json,
        lead_status: lead.lead_status,
        priority: lead.priority,
        pricing_requested: lead.pricing_requested,
        meeting_status: lead.meeting_status,
        document_received: lead.document_received,
        document_review_due_at: lead.document_review_due_at,
        direct_response_requested: lead.direct_response_requested,
        direct_response_due_at: lead.direct_response_due_at,
        last_message_at: lead.last_message_at,
        reminder_sent: lead.reminder_sent,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    console.error('Google Sheets webhook sync failed:', err);
  }
}

async function getOrCreateActiveLead(
  ownerJid: string,
  whatsappNumber: string,
  contactName: string,
): Promise<EnquiryLeadRow> {
  const existing = await query<EnquiryLeadRow>(
    `SELECT * FROM enquiry_leads
     WHERE whatsapp_number = $1
       AND ($2 = '' OR owner_jid = $2 OR owner_jid IS NULL)
     ORDER BY updated_at DESC
     LIMIT 1`,
    [whatsappNumber, ownerJid],
  );
  if (existing.rows[0]) {
    if (contactName && contactName !== 'Customer' && !existing.rows[0].contact_name) {
      await query('UPDATE enquiry_leads SET contact_name = $1 WHERE id = $2', [
        contactName,
        existing.rows[0].id,
      ]);
      existing.rows[0].contact_name = contactName;
    }
    return existing.rows[0];
  }

  const leadId = `ENQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const inserted = await query<EnquiryLeadRow>(
    `INSERT INTO enquiry_leads (lead_id, owner_jid, whatsapp_number, contact_name, state, lead_status)
     VALUES ($1, $2, $3, $4, 'awaiting_intent', 'New')
     RETURNING *`,
    [leadId, ownerJid || null, whatsappNumber, contactName],
  );
  const created = inserted.rows[0];
  if (!created) throw new Error('Failed to create enquiry lead');
  return created;
}

export async function handleInboundEnquiry(input: InboundEnquiryInput): Promise<InboundEnquiryResult> {
  const settings = await getEnquirySettings();
  const whatsappNumber = normalizeWhatsappNumber(input.senderJid);
  const cleanText = redactSensitiveText(input.text.trim());
  const now = new Date();
  const lead = await getOrCreateActiveLead(input.ownerJid, whatsappNumber, input.pushName);

  await query(
    `UPDATE enquiry_leads
     SET last_message_at = NOW(), reminder_sent = FALSE, updated_at = NOW()
     WHERE id = $1`,
    [lead.id],
  );

  // In ai_only mode, silently track leads, service, intents, and Personal Queue while letting the AI generate all replies
  if (settings.mode === 'ai_only') {
    const intent = detectGlobalIntent(cleanText, false);
    const detectedService = matchServiceFromMenu(cleanText);
    const updatedAnswers: Record<string, string> = { ...(lead.answers_json ?? {}) };
    if (cleanText) {
      const msgIndex = Object.keys(updatedAnswers).filter((k) => k.startsWith('message_')).length + 1;
      updatedAnswers[`message_${msgIndex}`] = cleanText;
    }

    await query(
      `UPDATE enquiry_leads
       SET selected_service = COALESCE(selected_service, $1),
           answers_json = $2::jsonb,
           updated_at = NOW()
       WHERE id = $3`,
      [detectedService?.serviceName ?? null, JSON.stringify(updatedAnswers), lead.id],
    );

    if (input.attachment) {
      const dueAt = addBusinessDays(now, 1);
      await query(
        `UPDATE enquiry_leads
         SET document_received = TRUE, document_review_due_at = $1, updated_at = NOW()
         WHERE id = $2`,
        [dueAt.toISOString(), lead.id],
      );
    }
    if (intent === 'urgent') {
      await query(
        `UPDATE enquiry_leads SET priority = 'Urgent', updated_at = NOW() WHERE id = $1`,
        [lead.id],
      );
    } else if (intent === 'direct_talk') {
      const dueAt = new Date(now.getTime() + settings.sla_hours * 60 * 60 * 1000);
      await query(
        `UPDATE enquiry_leads
         SET direct_response_requested = TRUE, direct_response_due_at = $1, updated_at = NOW()
         WHERE id = $2`,
        [dueAt.toISOString(), lead.id],
      );
      await query(
        `INSERT INTO personal_callback_queue (owner_jid, whatsapp_number, contact_name, lead_id, reason, due_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [input.ownerJid || null, whatsappNumber, lead.contact_name, lead.lead_id, cleanText, dueAt.toISOString()],
      );
    } else if (intent === 'pricing') {
      await query(
        `UPDATE enquiry_leads SET pricing_requested = TRUE, updated_at = NOW() WHERE id = $1`,
        [lead.id],
      );
    } else if (intent === 'meeting' || intent === 'free_meeting') {
      await query(
        `UPDATE enquiry_leads SET meeting_status = 'Link sent', updated_at = NOW() WHERE id = $1`,
        [lead.id],
      );
    }
    return { action: 'ai_fallback', leadId: lead.lead_id, state: lead.state };
  }

  const templates = await getTemplateMap(settings);

  // 1. Handle Document / Media Attachments with 30-minute grouping (G10 / G11)
  if (input.attachment) {
    const dueAt = addBusinessDays(now, 1);
    const flushAfter = new Date(now.getTime() + settings.doc_debounce_minutes * 60 * 1000);
    const metaEntry = {
      mediaType: input.attachment.mediaType,
      fileName: input.attachment.fileName ?? 'attachment',
      mimeType: input.attachment.mimeType ?? 'application/octet-stream',
      receivedAt: now.toISOString(),
    };

    const openBatch = await query<{ id: number; file_count: number; metadata_json: unknown[] }>(
      `SELECT id, file_count, metadata_json
       FROM enquiry_document_batches
       WHERE whatsapp_number = $1 AND ack_sent = FALSE AND flush_after > NOW()
       ORDER BY id DESC LIMIT 1`,
      [whatsappNumber],
    );

    if (openBatch.rows[0]) {
      const merged = [...(openBatch.rows[0].metadata_json ?? []), metaEntry];
      await query(
        `UPDATE enquiry_document_batches
         SET file_count = $1, metadata_json = $2::jsonb, flush_after = $3
         WHERE id = $4`,
        [merged.length, JSON.stringify(merged), flushAfter.toISOString(), openBatch.rows[0].id],
      );
    } else {
      await query(
        `INSERT INTO enquiry_document_batches (owner_jid, whatsapp_number, lead_id, file_count, metadata_json, flush_after)
         VALUES ($1, $2, $3, 1, $4::jsonb, $5)`,
        [input.ownerJid || null, whatsappNumber, lead.lead_id, JSON.stringify([metaEntry]), flushAfter.toISOString()],
      );
    }

    await query(
      `UPDATE enquiry_leads
       SET document_received = TRUE, document_review_due_at = $1, updated_at = NOW()
       WHERE id = $2`,
      [dueAt.toISOString(), lead.id],
    );

    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `Document received (${input.attachment.mediaType}); 30m grouping active`,
    });

    // If there is no caption text, queue the grouped M11 ack via the 30-min debounce tick
    if (!cleanText) {
      return { action: 'noop', leadId: lead.lead_id, state: lead.state };
    }
  }

  // 2. Check Global Intents first (Urgent, Meeting, Pricing, Direct talk, Family, NEW)
  const hasPendingMeetingOffer = lead.meeting_status === 'Link sent';
  const intent = detectGlobalIntent(cleanText, hasPendingMeetingOffer);

  if (intent === 'urgent') {
    await query(
      `UPDATE enquiry_leads
       SET priority = 'Urgent', state = 'urgent_pending_details', updated_at = NOW()
       WHERE id = $1`,
      [lead.id],
    );
    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `URGENT intent flagged for ${whatsappNumber}`,
    });
    return {
      action: 'reply',
      replyText: templates.M07,
      ownerWhatsapp: settings.owner_whatsapp || undefined,
      ownerAlertText: `🚨 URGENT WhatsApp Enquiry\nFrom: ${lead.contact_name || whatsappNumber} (${whatsappNumber})\nLead: ${lead.lead_id}\nMessage: "${cleanText}"`,
      leadId: lead.lead_id,
      state: 'urgent_pending_details',
    };
  }

  if (intent === 'free_meeting' || intent === 'meeting' || intent === 'confirm_meeting') {
    await query(
      `UPDATE enquiry_leads
       SET meeting_status = 'Link sent', updated_at = NOW()
       WHERE id = $1`,
      [lead.id],
    );
    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `Sent paid consultation TidyCal link (${intent})`,
    });
    return {
      action: 'reply',
      replyText: templates.M05,
      leadId: lead.lead_id,
      state: lead.state,
    };
  }

  if (intent === 'direct_talk') {
    const dueAt = new Date(now.getTime() + settings.sla_hours * 60 * 60 * 1000);
    await query(
      `UPDATE enquiry_leads
       SET direct_response_requested = TRUE, direct_response_due_at = $1, updated_at = NOW()
       WHERE id = $2`,
      [dueAt.toISOString(), lead.id],
    );
    await query(
      `INSERT INTO personal_callback_queue (owner_jid, whatsapp_number, contact_name, lead_id, reason, due_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.ownerJid || null, whatsappNumber, lead.contact_name, lead.lead_id, cleanText, dueAt.toISOString()],
    );
    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `Added ${whatsappNumber} to personal 12h response queue`,
    });
    return {
      action: 'reply',
      replyText: templates.M06,
      ownerWhatsapp: settings.owner_whatsapp || undefined,
      ownerAlertText: `📞 Direct Callback Request (12h SLA)\nFrom: ${lead.contact_name || whatsappNumber} (${whatsappNumber})\nLead: ${lead.lead_id}`,
      leadId: lead.lead_id,
      state: lead.state,
    };
  }

  if (intent === 'family_friends') {
    await query(
      `UPDATE enquiry_leads
       SET state = 'personal_ignored', lead_status = 'Closed', updated_at = NOW()
       WHERE id = $1`,
      [lead.id],
    );
    return {
      action: 'reply',
      replyText: templates.M08,
      leadId: lead.lead_id,
      state: 'personal_ignored',
    };
  }

  if (intent === 'pricing') {
    await query(
      `UPDATE enquiry_leads SET pricing_requested = TRUE, updated_at = NOW() WHERE id = $1`,
      [lead.id],
    );
    let replyText = templates.M03 ?? '';
    if (lead.state === 'collecting_answers' && lead.selected_service && lead.current_question_id) {
      const current = getQuestionById(
        lead.selected_service,
        lead.sub_service,
        lead.current_question_id,
      );
      if (current) {
        replyText = `${replyText}\n\n${current.step.prompt}`;
      }
    }
    return {
      action: 'reply',
      replyText,
      leadId: lead.lead_id,
      state: lead.state,
    };
  }

  if (intent === 'new_enquiry') {
    const newLeadId =
      lead.state === 'completed_pending_review'
        ? `ENQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
        : lead.lead_id;

    if (lead.state === 'completed_pending_review') {
      await query(
        `INSERT INTO enquiry_leads
           (lead_id, owner_jid, whatsapp_number, contact_name, state, lead_status, initial_ack_sent)
         VALUES ($1, $2, $3, $4, 'service_selection', 'Incomplete', TRUE)`,
        [newLeadId, input.ownerJid || null, whatsappNumber, lead.contact_name],
      );
    } else {
      await query(
        `UPDATE enquiry_leads
         SET state = 'service_selection',
             selected_service = NULL,
             sub_service = NULL,
             current_question_id = NULL,
             answers_json = '{}'::jsonb,
             lead_status = 'Incomplete',
             initial_ack_sent = TRUE,
             updated_at = NOW()
         WHERE id = $1`,
        [lead.id],
      );
    }

    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `Sent 9-service menu (M02) to ${whatsappNumber}`,
    });

    return {
      action: 'reply',
      replyText: templates.M02,
      leadId: newLeadId,
      state: 'service_selection',
    };
  }

  // 3. Urgent follow-up details
  if (lead.state === 'urgent_pending_details') {
    const updatedAnswers = { ...lead.answers_json, urgent_details: cleanText };
    await query(
      `UPDATE enquiry_leads
       SET answers_json = $1::jsonb,
           state = 'completed_pending_review',
           lead_status = 'Completed – Review',
           updated_at = NOW()
       WHERE id = $2`,
      [JSON.stringify(updatedAnswers), lead.id],
    );
    return {
      action: 'reply',
      replyText: templates.M04,
      ownerWhatsapp: settings.owner_whatsapp || undefined,
      ownerAlertText: `🚨 URGENT Details Received\nFrom: ${lead.contact_name || whatsappNumber} (${whatsappNumber})\nDetails: ${cleanText}`,
      leadId: lead.lead_id,
      state: 'completed_pending_review',
    };
  }

  // 4. Service Selection (1..9)
  if (lead.state === 'service_selection') {
    const service = matchServiceFromMenu(cleanText);
    if (!service) {
      return {
        action: 'reply',
        replyText: `Please reply with a number from 1 to 9 to select a service:\n\n${templates.M02}`,
        leadId: lead.lead_id,
        state: 'service_selection',
      };
    }

    if (service.immediateTemplateKey) {
      const updatedRes = await query<EnquiryLeadRow>(
        `UPDATE enquiry_leads
         SET selected_service = $1,
             state = 'completed_pending_review',
             lead_status = 'Completed – Review',
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [service.serviceName, lead.id],
      );
      const updated = updatedRes.rows[0] ?? lead;
      await syncLeadToGoogleSheets(settings, updated, 'enquiry_completed');
      return {
        action: 'reply',
        replyText: templates[service.immediateTemplateKey] ?? templates.M04,
        ownerWhatsapp: settings.owner_whatsapp || undefined,
        ownerAlertText: `✅ New ${service.serviceName} Enquiry\nFrom: ${updated.contact_name || whatsappNumber} (${whatsappNumber})\nLead: ${updated.lead_id}`,
        leadId: updated.lead_id,
        state: 'completed_pending_review',
      };
    }

    const sub = service.defaultSubService ?? 'standard';
    const steps = service.subServices[sub] ?? [];
    const firstQ = findNextQuestion(steps, 0, {});
    if (!firstQ) {
      return { action: 'reply', replyText: templates.M04, leadId: lead.lead_id };
    }

    await query(
      `UPDATE enquiry_leads
       SET selected_service = $1,
           sub_service = $2,
           current_question_id = $3,
           state = 'collecting_answers',
           lead_status = 'Incomplete',
           updated_at = NOW()
       WHERE id = $4`,
      [service.serviceName, sub, firstQ.id, lead.id],
    );

    return {
      action: 'reply',
      replyText: firstQ.prompt,
      leadId: lead.lead_id,
      state: 'collecting_answers',
    };
  }

  // 5. Collecting Answers Step-by-Step
  if (lead.state === 'collecting_answers' && lead.selected_service && lead.current_question_id) {
    const current = getQuestionById(
      lead.selected_service,
      lead.sub_service,
      lead.current_question_id,
    );
    if (!current) {
      return { action: 'reply', replyText: templates.M02, leadId: lead.lead_id };
    }

    let answerValue = cleanText;
    let nextSubService = lead.sub_service ?? current.service.defaultSubService ?? 'standard';
    let nextSteps = current.steps;
    let nextStartIndex = current.index + 1;

    if (current.step.options && current.step.options.length > 0) {
      const matchedOpt = matchQuestionOption(current.step, cleanText);
      if (!matchedOpt) {
        return {
          action: 'reply',
          replyText: `Please choose one of the listed options.\n\n${current.step.prompt}`,
          leadId: lead.lead_id,
          state: 'collecting_answers',
        };
      }
      answerValue = matchedOpt.label;
      if (matchedOpt.nextSubService) {
        nextSubService = matchedOpt.nextSubService;
        nextSteps = current.service.subServices[nextSubService] ?? [];
        nextStartIndex = 0;
      }
    }

    const updatedAnswers = {
      ...lead.answers_json,
      [current.step.fieldKey]: answerValue,
    };

    const nextQ = findNextQuestion(nextSteps, nextStartIndex, updatedAnswers);
    if (nextQ) {
      await query(
        `UPDATE enquiry_leads
         SET sub_service = $1,
             current_question_id = $2,
             answers_json = $3::jsonb,
             updated_at = NOW()
         WHERE id = $4`,
        [nextSubService, nextQ.id, JSON.stringify(updatedAnswers), lead.id],
      );
      return {
        action: 'reply',
        replyText: nextQ.prompt,
        leadId: lead.lead_id,
        state: 'collecting_answers',
      };
    }

    // All questions completed -> M04 + Owner notification + Google Sheets sync
    const completedRes = await query<EnquiryLeadRow>(
      `UPDATE enquiry_leads
       SET sub_service = $1,
           current_question_id = NULL,
           answers_json = $2::jsonb,
           state = 'completed_pending_review',
           lead_status = 'Completed – Review',
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [nextSubService, JSON.stringify(updatedAnswers), lead.id],
    );
    const completed = completedRes.rows[0] ?? lead;
    await syncLeadToGoogleSheets(settings, completed, 'enquiry_completed');

    const answerLines = Object.entries(updatedAnswers)
      .map(([k, v]) => `• ${k}: ${v}`)
      .join('\n');

    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `Completed ${completed.selected_service} enquiry (${completed.lead_id})`,
    });

    return {
      action: 'reply',
      replyText: templates.M04,
      ownerWhatsapp: settings.owner_whatsapp || undefined,
      ownerAlertText: `✅ Completed Enquiry (${completed.lead_id})\nFrom: ${completed.contact_name || whatsappNumber} (${whatsappNumber})\nService: ${completed.selected_service}\n\n${answerLines}`,
      leadId: completed.lead_id,
      state: 'completed_pending_review',
    };
  }

  // 6. First contact (M01) vs Unrelated / AI fallback
  if (!lead.initial_ack_sent) {
    await query(
      `UPDATE enquiry_leads SET initial_ack_sent = TRUE, updated_at = NOW() WHERE id = $1`,
      [lead.id],
    );
    await logActivity({
      ownerJid: input.ownerJid || null,
      eventType: 'enquiry',
      recipient: whatsappNumber,
      payloadSummary: `Sent initial M01 acknowledgement to ${whatsappNumber}`,
    });
    return {
      action: 'reply',
      replyText: templates.M01,
      leadId: lead.lead_id,
      state: lead.state,
    };
  }

  if (settings.mode === 'hybrid') {
    return { action: 'ai_fallback', leadId: lead.lead_id, state: lead.state };
  }

  return {
    action: 'reply',
    replyText:
      'Please type NEW to start a service enquiry, URGENT for an urgent matter, or ask to book a consultation.',
    leadId: lead.lead_id,
    state: lead.state,
  };
}

export async function runScheduledTicks(): Promise<{
  dispatches: Array<{ whatsapp_number: string; message: string; kind: 'doc_ack' | 'reminder_24h' }>;
}> {
  const settings = await getEnquirySettings();
  const templates = await getTemplateMap(settings);
  const dispatches: Array<{
    whatsapp_number: string;
    message: string;
    kind: 'doc_ack' | 'reminder_24h';
  }> = [];

  // 1. Flush expired 30-min document batches
  const dueDocs = await query<{ id: number; whatsapp_number: string; owner_jid: string | null }>(
    `UPDATE enquiry_document_batches
     SET ack_sent = TRUE
     WHERE ack_sent = FALSE AND flush_after <= NOW()
     RETURNING id, whatsapp_number, owner_jid`,
  );

  for (const batch of dueDocs.rows) {
    if (templates.M11) {
      dispatches.push({
        whatsapp_number: batch.whatsapp_number,
        message: templates.M11,
        kind: 'doc_ack',
      });
      await logActivity({
        ownerJid: batch.owner_jid,
        eventType: 'enquiry',
        recipient: batch.whatsapp_number,
        payloadSummary: `Sent grouped M11 document acknowledgement to ${batch.whatsapp_number}`,
      });
    }
  }

  // 2. Send single 24-hour inactivity reminder (M13) for incomplete leads
  if (settings.reminder_enabled && templates.M13) {
    const dueReminders = await query<{
      id: number;
      whatsapp_number: string;
      owner_jid: string | null;
      selected_service: string | null;
      sub_service: string | null;
      current_question_id: string | null;
    }>(
      `UPDATE enquiry_leads
       SET reminder_sent = TRUE, updated_at = NOW()
       WHERE state IN ('service_selection', 'collecting_answers')
         AND reminder_sent = FALSE
         AND last_message_at <= NOW() - INTERVAL '24 hours'
       RETURNING id, whatsapp_number, owner_jid, selected_service, sub_service, current_question_id`,
    );

    for (const row of dueReminders.rows) {
      let msg = templates.M13;
      if (row.selected_service && row.current_question_id) {
        const q = getQuestionById(row.selected_service, row.sub_service, row.current_question_id);
        if (q) msg = `${msg}\n\n${q.step.prompt}`;
      }
      dispatches.push({
        whatsapp_number: row.whatsapp_number,
        message: msg,
        kind: 'reminder_24h',
      });
      await logActivity({
        ownerJid: row.owner_jid,
        eventType: 'enquiry',
        recipient: row.whatsapp_number,
        payloadSummary: `Sent 24h inactivity reminder (M13) to ${row.whatsapp_number}`,
      });
    }
  }

  return { dispatches };
}

export async function handleTidyCalWebhook(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  updatedLeadId: string | null;
  whatsappNumber: string | null;
  confirmationText: string | null;
  ownerAlertText: string | null;
  ownerWhatsapp: string | null;
}> {
  const settings = await getEnquirySettings();
  const templates = await getTemplateMap(settings);

  // TidyCal payloads vary by version; extract phone/email/status safely
  const body = (payload.data as Record<string, unknown> | undefined) ?? payload;
  const contact = (body.contact as Record<string, unknown> | undefined) ?? {};
  const rawPhone = String(
    body.phone ?? contact.phone ?? body.whatsapp_number ?? '',
  ).replace(/[^\d+]/g, '');
  const eventName = String(payload.event ?? body.status ?? 'booking.created').toLowerCase();
  const meetingStatus = eventName.includes('cancel')
    ? 'Cancelled'
    : eventName.includes('paid')
      ? 'Paid'
      : 'Booked';

  if (!rawPhone) {
    return {
      ok: true,
      updatedLeadId: null,
      whatsappNumber: null,
      confirmationText: null,
      ownerAlertText: null,
      ownerWhatsapp: null,
    };
  }

  const normalizedPhone = rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`;
  const updated = await query<EnquiryLeadRow>(
    `UPDATE enquiry_leads
     SET meeting_status = $1, updated_at = NOW()
     WHERE whatsapp_number = $2
     RETURNING *`,
    [meetingStatus, normalizedPhone],
  );
  const lead = updated.rows[0] ?? null;

  if (lead) {
    await syncLeadToGoogleSheets(settings, lead, 'tidycal_booking');
  }

  await logActivity({
    ownerJid: lead?.owner_jid ?? null,
    eventType: 'enquiry',
    recipient: normalizedPhone,
    payloadSummary: `TidyCal webhook updated meeting_status=${meetingStatus} for ${normalizedPhone}`,
  });

  return {
    ok: true,
    updatedLeadId: lead?.lead_id ?? null,
    whatsappNumber: normalizedPhone,
    confirmationText: meetingStatus !== 'Cancelled' ? (templates.M12 ?? null) : null,
    ownerWhatsapp: settings.owner_whatsapp || null,
    ownerAlertText: `📅 Consultation ${meetingStatus} via TidyCal\nContact: ${normalizedPhone}${lead ? ` (${lead.lead_id})` : ''}`,
  };
}

export { SERVICE_CATALOG };
