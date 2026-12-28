export type DefaultEnquiryTemplate = {
  template_key: string;
  title: string;
  trigger_description: string;
  message_text: string;
};

export const DEFAULT_ENQUIRY_TEMPLATES: DefaultEnquiryTemplate[] = [
  {
    template_key: 'M01',
    title: 'Default Acknowledgement',
    trigger_description: 'First inbound message / general acknowledgement',
    message_text:
      'Thank you for your message. I appreciate you reaching out. I may not be immediately available to respond, but I will review your message and get back to you within {{sla_hours}} hours. If you are contacting me for a new business enquiry, please type NEW, and I will guide you through the next steps. Thank you for your patience and understanding.',
  },
  {
    template_key: 'M02',
    title: 'Main Services Menu',
    trigger_description: 'User types NEW (case-insensitive)',
    message_text:
      'Thank you for your interest in our professional services. Please select the service you require:\n1. Income Tax\n2. GST\n3. Business Registration\n4. GST Registration\n5. US Company Registration\n6. US Company Audit\n7. US Tax Filing\n8. Loan & Business Funding\n9. Other Services\n\nPlease reply with the relevant option number. I will guide you through the next steps and collect the necessary details to understand your requirements. Thank you!',
  },
  {
    template_key: 'M03',
    title: 'Pricing Interruption',
    trigger_description: 'User asks for pricing during any flow',
    message_text:
      'Thank you for your enquiry. Our professional fees depend on the nature and scope of the services required. We request you to complete the questions above so that we can properly understand your requirements. Once we receive the necessary details, our team will review your enquiry and get back to you with the applicable professional fees. Thank you for your understanding.',
  },
  {
    template_key: 'M04',
    title: 'Enquiry Completed',
    trigger_description: 'All service questions answered',
    message_text:
      'Thank you for sharing the details. We have received your requirements. Our team will review the information and get back to you with the applicable professional fees and next steps. Thank you for your patience.',
  },
  {
    template_key: 'M05',
    title: 'Paid Consultation',
    trigger_description: 'User asks for a meeting / call / consultation',
    message_text:
      'Thank you for your interest in scheduling a consultation. Please note that all consultations are paid.\nConsultation Fee: {{consultation_fee}}\nIf you would like to proceed, you can book your appointment and make the payment using the link below:\n{{tidycal_url}}\nOnce your booking is completed, you will receive the meeting confirmation. Thank you!',
  },
  {
    template_key: 'M06',
    title: 'Direct Conversation Request',
    trigger_description: 'User chooses Talk to Me Directly',
    message_text:
      'Thank you for your request. Your message has been added to my personal response queue. Please allow up to {{sla_hours}} hours for me to get back to you. If the matter is genuinely urgent, please type URGENT. Thank you for your patience.',
  },
  {
    template_key: 'M07',
    title: 'Urgent Acknowledgement',
    trigger_description: 'User chooses Urgent Matter / types URGENT',
    message_text:
      'Thank you. Please briefly describe the urgent matter and include any relevant deadline. I have flagged your message for attention.',
  },
  {
    template_key: 'M08',
    title: 'Family / Friends Acknowledgement',
    trigger_description: 'User chooses Family / Friends',
    message_text:
      'Thank you for your message. I have received it and will get back to you when I am available.',
  },
  {
    template_key: 'M09',
    title: 'GST Registration Acknowledgement',
    trigger_description: 'User selects 4. GST Registration',
    message_text:
      'Thank you for your interest in GST Registration Services. We have received your enquiry. Our team will review your requirement and get back to you with the necessary details and next steps. Thank you for reaching out.',
  },
  {
    template_key: 'M10',
    title: 'Other Services',
    trigger_description: 'User selects 9. Other Services',
    message_text:
      'Thank you for reaching out. Please briefly describe the professional service or assistance you require. Kindly provide as much information as possible so that we can understand your requirement and guide you accordingly. Thank you!',
  },
  {
    template_key: 'M11',
    title: 'Document Received',
    trigger_description: 'User sends a document attachment (grouped over 30 mins)',
    message_text:
      'Thank you for sharing the documents. We have received your documents. Our team will review them and get back to you within one business day. Thank you for your patience and cooperation.\n\nNote: For your security, please do not share sensitive tax IDs, bank credentials, or passwords in chat.',
  },
  {
    template_key: 'M12',
    title: 'Meeting Booking Completed',
    trigger_description: 'TidyCal confirms booking / payment via webhook',
    message_text:
      'Your consultation booking has been received. You will receive the meeting details and confirmation through the booking system. Thank you.',
  },
  {
    template_key: 'M13',
    title: 'Inactive Reminder (24h)',
    trigger_description: 'One reminder after 24 hours of inactivity',
    message_text:
      'Just following up on your enquiry. Please reply to the pending question whenever convenient so we can continue assisting you.',
  },
];

export type GlobalIntent =
  | 'new_enquiry'
  | 'urgent'
  | 'free_meeting'
  | 'meeting'
  | 'confirm_meeting'
  | 'pricing'
  | 'direct_talk'
  | 'family_friends'
  | null;

const URGENT_RE = /\b(urgent|emergency|immediately|asap|today deadline)\b/i;
const FREE_MEETING_RE = /\b(free\s+(call|meeting|consultation|session)|without\s+fee|no\s+fee)\b/i;
const MEETING_RE = /\b(meeting|call|consultation|appointment|speak|discuss|talk to you|book a slot)\b/i;
const DIRECT_RE = /\b(talk to me directly|speak to you personally|direct call|personal conversation|talk directly)\b/i;
const PRICING_RE = /\b(price|pricing|fees?|charges?|quotation|quote|how much|cost)\b/i;
const FAMILY_RE = /\b(family|friend|friends|personal message)\b/i;

export function detectGlobalIntent(text: string, hasPendingMeetingOffer: boolean): GlobalIntent {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();

  if (upper === 'NEW') return 'new_enquiry';
  if (upper === 'CONFIRM' && hasPendingMeetingOffer) return 'confirm_meeting';
  if (URGENT_RE.test(trimmed)) return 'urgent';
  if (DIRECT_RE.test(trimmed)) return 'direct_talk';
  if (FREE_MEETING_RE.test(trimmed)) return 'free_meeting';
  if (MEETING_RE.test(trimmed)) return 'meeting';
  if (PRICING_RE.test(trimmed)) return 'pricing';
  if (FAMILY_RE.test(trimmed) && trimmed.length <= 40) return 'family_friends';

  return null;
}

export function interpolateTemplate(
  templateText: string,
  vars: {
    consultation_fee: string;
    tidycal_url: string;
    sla_hours: number;
  },
): string {
  return templateText
    .replace(/\{\{\s*consultation_fee\s*\}\}/g, vars.consultation_fee)
    .replace(/\{\{\s*tidycal_url\s*\}\}/g, vars.tidycal_url)
    .replace(/\{\{\s*sla_hours\s*\}\}/g, String(vars.sla_hours));
}

export function redactSensitiveText(input: string): string {
  return input
    // Indian PAN (ABCDE1234F)
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/gi, '[REDACTED_PAN]')
    // Aadhaar (12 digits with optional spaces/hyphens)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_ID]')
    // Bank/Card numbers (13-19 consecutive digits)
    .replace(/\b\d{13,19}\b/g, '[REDACTED_ACCOUNT]');
}
