import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ENQUIRY_TEMPLATES,
  detectGlobalIntent,
  interpolateTemplate,
  redactSensitiveText,
} from './templates.js';
import {
  findNextQuestion,
  getQuestionById,
  matchQuestionOption,
  matchServiceFromMenu,
  SERVICE_CATALOG,
} from './questionTree.js';

test('all 13 message templates (M01-M13) exist with non-empty text', () => {
  assert.equal(DEFAULT_ENQUIRY_TEMPLATES.length, 13);
  for (let i = 1; i <= 13; i++) {
    const key = `M${String(i).padStart(2, '0')}`;
    const tpl = DEFAULT_ENQUIRY_TEMPLATES.find((t) => t.template_key === key);
    assert.ok(tpl, `Missing template ${key}`);
    assert.ok(tpl.message_text.trim().length > 10, `Empty template ${key}`);
  }
});

test('interpolateTemplate injects consultation_fee, tidycal_url, and sla_hours', () => {
  const m05 = DEFAULT_ENQUIRY_TEMPLATES.find((t) => t.template_key === 'M05');
  assert.ok(m05);
  const rendered = interpolateTemplate(m05.message_text, {
    consultation_fee: '₹15,000 for 20 minutes',
    tidycal_url: 'https://tidycal.com/tykhatri1/paid-consultation',
    sla_hours: 12,
  });
  assert.ok(rendered.includes('₹15,000 for 20 minutes'));
  assert.ok(rendered.includes('https://tidycal.com/tykhatri1/paid-consultation'));
});

test('detectGlobalIntent recognizes NEW, URGENT, pricing, meeting, free meeting, direct talk, family, and CONFIRM', () => {
  assert.equal(detectGlobalIntent('new', false), 'new_enquiry');
  assert.equal(detectGlobalIntent('NEW', false), 'new_enquiry');
  assert.equal(detectGlobalIntent('This is URGENT please help', false), 'urgent');
  assert.equal(detectGlobalIntent('How much are your fees?', false), 'pricing');
  assert.equal(detectGlobalIntent('Can we schedule a consultation call?', false), 'meeting');
  assert.equal(detectGlobalIntent('Can I get a free call first?', false), 'free_meeting');
  assert.equal(detectGlobalIntent('I want to talk to me directly', false), 'direct_talk');
  assert.equal(detectGlobalIntent('Family message', false), 'family_friends');
  assert.equal(detectGlobalIntent('CONFIRM', true), 'confirm_meeting');
  assert.equal(detectGlobalIntent('CONFIRM', false), null);
});

test('redactSensitiveText masks PAN, Aadhaar, and bank/card digits', () => {
  const raw = 'My PAN is ABCDE1234F, Aadhaar 1234 5678 9012, and account 1234567890123456.';
  const redacted = redactSensitiveText(raw);
  assert.ok(!redacted.includes('ABCDE1234F'));
  assert.ok(!redacted.includes('1234 5678 9012'));
  assert.ok(!redacted.includes('1234567890123456'));
  assert.ok(redacted.includes('[REDACTED_PAN]'));
  assert.ok(redacted.includes('[REDACTED_ID]'));
  assert.ok(redacted.includes('[REDACTED_ACCOUNT]'));
});

test('matchServiceFromMenu maps all 9 services by number and name', () => {
  assert.equal(SERVICE_CATALOG.length, 9);
  const expected = [
    'Income Tax',
    'GST',
    'Business Registration',
    'GST Registration',
    'US Company Registration',
    'US Company Audit',
    'US Tax Filing',
    'Loan & Business Funding',
    'Other Services',
  ];
  for (let i = 0; i < expected.length; i++) {
    const byNum = matchServiceFromMenu(String(i + 1));
    assert.equal(byNum?.serviceName, expected[i]);
    const byName = matchServiceFromMenu(expected[i]!);
    assert.equal(byName?.serviceName, expected[i]);
  }
  assert.equal(matchServiceFromMenu('invalid option'), null);
});

test('Income Tax and GST sub-service branching routes to all child question trees', () => {
  const itRoot = getQuestionById('Income Tax', 'root', 'it_type');
  assert.ok(itRoot);
  assert.equal(matchQuestionOption(itRoot.step, '1')?.nextSubService, 'individual');
  assert.equal(matchQuestionOption(itRoot.step, '2')?.nextSubService, 'business');
  assert.equal(matchQuestionOption(itRoot.step, '3')?.nextSubService, 'notice');

  const gstRoot = getQuestionById('GST', 'root', 'gst_type');
  assert.ok(gstRoot);
  assert.equal(matchQuestionOption(gstRoot.step, '1')?.nextSubService, 'return_filing');
  assert.equal(matchQuestionOption(gstRoot.step, '2')?.nextSubService, 'refund');
  assert.equal(matchQuestionOption(gstRoot.step, '3')?.nextSubService, 'notice');
});

test('US Tax Filing branches into Individual and Business (LLC/Corporate)', () => {
  const usRoot = getQuestionById('US Tax Filing', 'root', 'us_tax_type');
  assert.ok(usRoot);
  assert.equal(matchQuestionOption(usRoot.step, '1')?.nextSubService, 'individual');
  assert.equal(matchQuestionOption(usRoot.step, '2')?.nextSubService, 'business');
  assert.equal(matchQuestionOption(usRoot.step, '3')?.nextSubService, 'business');
});

test('Loan & Business Funding skips outstanding loan question when has_running_loans = No', () => {
  const current = getQuestionById('Loan & Business Funding', 'standard', 'loan_running');
  assert.ok(current);
  const optNo = matchQuestionOption(current.step, '2');
  assert.equal(optNo?.label, 'No');

  const nextWhenNo = findNextQuestion(current.steps, current.index + 1, {
    has_running_loans: 'No',
  });
  assert.equal(nextWhenNo, null);

  const nextWhenYes = findNextQuestion(current.steps, current.index + 1, {
    has_running_loans: 'Yes',
  });
  assert.equal(nextWhenYes?.id, 'loan_outstanding');
});
