import assert from 'node:assert/strict';

const BASE = process.env.API_BASE_URL || 'http://localhost:4000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const INTERNAL_TOKEN = process.env.API_ADMIN_TOKEN;
const TEST_PHONE = '910000000001';
const TEST_JID = `${TEST_PHONE}@s.whatsapp.net`;

assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD && INTERNAL_TOKEN, 'Missing env vars');

async function jsonFetch(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, options);
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body };
}

async function run() {
  console.log('1. Checking health & auth guard...');
  const health = await jsonFetch('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);

  const unauth = await jsonFetch('/api/enquiries/settings');
  assert.equal(unauth.status, 401);

  const login = await jsonFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.ok(cookie, 'Expected session cookie');

  const authHeaders = { 'Content-Type': 'application/json', cookie };
  const internalHeaders = { 'Content-Type': 'application/json', 'x-api-token': INTERNAL_TOKEN };

  const origSettings = (await jsonFetch('/api/enquiries/settings', { headers: { cookie } })).body;

  try {
    console.log('2. Testing ai_only mode (all replies -> AI + silent tracking)...');
    await jsonFetch('/api/enquiries/settings', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ ...origSettings, mode: 'ai_only' }),
    });

    const aiMsg = await jsonFetch('/api/internal/enquiry/inbound', {
      method: 'POST',
      headers: internalHeaders,
      body: JSON.stringify({
        ownerJid: '919363574972@s.whatsapp.net',
        senderJid: TEST_JID,
        pushName: 'E2E Test User',
        text: 'I want to talk directly about GST',
      }),
    });
    assert.equal(aiMsg.status, 200);
    assert.equal(aiMsg.body.action, 'ai_fallback');

    console.log('3. Testing hybrid mode (M01 -> NEW -> M02 -> Service 8 -> Pricing M03 -> Meeting M05 -> M04)...');
    await jsonFetch('/api/enquiries/settings', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        ...origSettings,
        mode: 'hybrid',
        owner_whatsapp: '919999999999',
      }),
    });

    // Clean test phone lead first so M01 triggers cleanly
    if (aiMsg.body.leadId) {
      await jsonFetch(`/api/enquiries/leads/${aiMsg.body.leadId}`, {
        method: 'DELETE',
        headers: { cookie },
      });
    }

    const step = async (text, attachment = null) => {
      const r = await jsonFetch('/api/internal/enquiry/inbound', {
        method: 'POST',
        headers: internalHeaders,
        body: JSON.stringify({
          ownerJid: '919363574972@s.whatsapp.net',
          senderJid: TEST_JID,
          pushName: 'E2E Test User',
          text,
          attachment,
        }),
      });
      assert.equal(r.status, 200);
      return r.body;
    };

    const m01 = await step('Hello');
    assert.equal(m01.action, 'reply');
    assert.ok(m01.replyText.includes('12 hours'));

    const m02 = await step('NEW');
    assert.ok(m02.replyText.includes('1. Income Tax'));
    assert.ok(m02.replyText.includes('9. Other Services'));

    const s8 = await step('8');
    assert.ok(s8.replyText.includes('legal form'));

    const q1 = await step('3'); // Company
    assert.ok(q1.replyText.includes('annual turnover'));

    // Pricing interruption mid-flow -> M03 + repeats annual turnover question
    const m03 = await step('How much will this cost?');
    assert.ok(m03.replyText.includes('professional fees depend on the nature'));
    assert.ok(m03.replyText.includes('annual turnover'));

    // Meeting interruption -> M05
    const m05 = await step('Can we schedule a call?');
    assert.ok(m05.replyText.includes('15,000'));
    assert.ok(m05.replyText.includes('tidycal.com'));

    // Resume Q2..Q6 (No running loans -> skips Q7 -> M04)
    await step('50 Lakhs INR');
    await step('1'); // GST Yes
    await step('1'); // Both available
    await step('20 Lakhs INR');
    const m04 = await step('2'); // No running loans
    assert.equal(m04.state, 'completed_pending_review');
    assert.ok(m04.replyText.includes('received your requirements'));
    assert.ok(m04.ownerAlertText.includes('Completed Enquiry'));

    // Urgent & Family
    const m07 = await step('URGENT tax notice deadline today');
    assert.ok(m07.ownerAlertText.includes('URGENT'));
    const m08 = await step('Family message');
    assert.equal(m08.state, 'personal_ignored');

    // Document attachment -> 30-min debounce noop
    const docRes = await step('', { mediaType: 'document', fileName: 'test.pdf', mimeType: 'application/pdf' });
    assert.equal(docRes.action, 'noop');

    console.log('4. Testing TidyCal webhook, Templates CRUD, CSV Export, and Bulk Delete...');
    const tidy = await jsonFetch('/api/webhooks/tidycal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'booking.created', data: { phone: `+${TEST_PHONE}` } }),
    });
    assert.equal(tidy.status, 200);
    assert.equal(tidy.body.updatedLeadId, m01.leadId);

    const csv = await jsonFetch('/api/enquiries/leads/export.csv', { headers: { cookie } });
    assert.equal(csv.status, 200);
    assert.ok(csv.body.includes(m01.leadId));

    const createTpl = await jsonFetch('/api/enquiries/templates', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        template_key: 'M99_E2E',
        title: 'E2E Test Template',
        trigger_description: 'Test',
        message_text: 'Hello E2E',
        is_active: true,
      }),
    });
    assert.equal(createTpl.status, 201);

    const delTpl = await jsonFetch('/api/enquiries/templates/M99_E2E', {
      method: 'DELETE',
      headers: { cookie },
    });
    assert.equal(delTpl.status, 200);

    console.log('5. Testing cleanup & bulk delete...');
    const leadsList = (await jsonFetch('/api/enquiries/leads', { headers: { cookie } })).body;
    const testLeadIds = leadsList.filter((l) => l.whatsapp_number === `+${TEST_PHONE}`).map((l) => l.lead_id);
    if (testLeadIds.length > 0) {
      const bulkDelLeads = await jsonFetch('/api/enquiries/leads/bulk-delete', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ leadIds: testLeadIds }),
      });
      assert.equal(bulkDelLeads.status, 200);
    }

    const queueList = (await jsonFetch('/api/enquiries/queue', { headers: { cookie } })).body;
    const testQueueIds = queueList.filter((q) => q.whatsapp_number === `+${TEST_PHONE}`).map((q) => q.id);
    if (testQueueIds.length > 0) {
      const bulkDelQueue = await jsonFetch('/api/enquiries/queue/bulk-delete', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ ids: testQueueIds }),
      });
      assert.equal(bulkDelQueue.status, 200);
    }

    console.log('ALL E2E CHECKS PASSED!');
  } finally {
    // Restore original settings (ai_only)
    await jsonFetch('/api/enquiries/settings', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify(origSettings),
    });
  }
}

run().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
