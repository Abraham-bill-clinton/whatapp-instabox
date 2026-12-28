import { Router } from 'express';
import { query, logActivity } from '../db.js';

type AiProvider = 'openai' | 'anthropic' | 'gemini';

function detectProviderFromKey(apiKey: string): AiProvider | null {
  const trimmed = apiKey.trim();
  if (trimmed.startsWith('sk-ant-')) return 'anthropic';
  if (trimmed.startsWith('AIza') || trimmed.startsWith('AQ.')) return 'gemini';
  if (trimmed.startsWith('sk-')) return 'openai';
  return null;
}

async function fetchModelsForProvider(provider: AiProvider, apiKey: string): Promise<string[]> {
  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`OpenAI rejected the API key (${res.status})`);
    }
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    const preferred = ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini', 'o3-mini'];
    const allIds = (json.data ?? [])
      .map((m) => m.id)
      .filter((id) => /^(gpt-4|gpt-3\.5|o1|o3|o4)/.test(id) && !id.includes('audio') && !id.includes('realtime'));
    const sorted = [
      ...preferred.filter((id) => allIds.includes(id)),
      ...allIds.filter((id) => !preferred.includes(id)).sort(),
    ];
    return sorted.slice(0, 25);
  }

  if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
    });
    if (!res.ok) {
      throw new Error(`Anthropic rejected the API key (${res.status})`);
    }
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data ?? []).map((m) => m.id);
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
  );
  if (!res.ok) {
    throw new Error(`Gemini rejected the API key (${res.status})`);
  }
  const json = (await res.json()) as {
    models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
  };
  const preferred = [
    'gemini-3.5-flash-lite',
    'gemini-3-flash-preview',
    'gemini-flash-latest',
    'gemini-pro-latest',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
  ];
  const allIds = (json.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter(
      (name) =>
        name.startsWith('gemini-') &&
        !/(tts|image|embedding|robotics|computer-use|deep-research|aqa)/i.test(name),
    );
  return [
    ...preferred.filter((id) => allIds.includes(id)),
    ...allIds.filter((id) => !preferred.includes(id)),
  ];
}

export const aiConfigRouter = Router();

function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 7)}••••${trimmed.slice(-4)}`;
}

function sanitizeAiConfigRow(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  const rawKey = typeof row.ai_api_key === 'string' ? row.ai_api_key : '';
  const { ai_api_key: _omitted, ...rest } = row;
  return {
    ...rest,
    has_api_key: rawKey.trim().length > 0,
    ai_api_key_masked: maskApiKey(rawKey),
  };
}

aiConfigRouter.get('/', async (_req, res) => {
  const result = await query('SELECT * FROM ai_settings WHERE id = 1');
  res.json(sanitizeAiConfigRow(result.rows[0]));
});

aiConfigRouter.post('/detect-models', async (req, res) => {
  const apiKey = typeof req.body?.api_key === 'string' ? req.body.api_key.trim() : '';
  if (!apiKey) {
    res.status(400).json({ error: 'api_key is required' });
    return;
  }

  const provider = detectProviderFromKey(apiKey);
  if (!provider) {
    res.status(400).json({
      error: 'Unrecognized key prefix. Supported: OpenAI (sk-...), Claude (sk-ant-...), Gemini (AIza... / AQ....)',
    });
    return;
  }

  try {
    const models = await fetchModelsForProvider(provider, apiKey);
    res.json({ provider, valid: true, models });
  } catch (err) {
    res.status(400).json({
      provider,
      valid: false,
      error: err instanceof Error ? err.message : 'Failed to verify API key',
    });
  }
});

aiConfigRouter.put('/', async (req, res) => {
  const {
    enabled,
    master_paused,
    system_prompt,
    knowledge_base,
    ai_provider,
    ai_api_key,
    model_name,
    reply_in_groups,
    cooldown_seconds,
    business_hours_only,
    business_start,
    business_end,
    off_hours_message,
  } = req.body ?? {};

  const cleanApiKey =
    typeof ai_api_key === 'string' && ai_api_key.trim() ? ai_api_key.trim() : null;

  const detectedProvider = cleanApiKey
    ? detectProviderFromKey(cleanApiKey) ?? ai_provider
    : ai_provider;

  const result = await query(
    `UPDATE ai_settings
     SET enabled = COALESCE($1, enabled),
         master_paused = COALESCE($2, master_paused),
         system_prompt = COALESCE($3, system_prompt),
         knowledge_base = COALESCE($4, knowledge_base),
         ai_provider = COALESCE($5, ai_provider),
         ai_api_key = COALESCE($6, ai_api_key),
         model_name = COALESCE($7, model_name),
         reply_in_groups = COALESCE($8, reply_in_groups),
         cooldown_seconds = COALESCE($9, cooldown_seconds),
         business_hours_only = COALESCE($10, business_hours_only),
         business_start = COALESCE($11, business_start),
         business_end = COALESCE($12, business_end),
         off_hours_message = COALESCE($13, off_hours_message),
         updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [
      enabled,
      master_paused,
      system_prompt,
      knowledge_base,
      detectedProvider,
      cleanApiKey,
      model_name,
      reply_in_groups,
      cooldown_seconds,
      business_hours_only,
      business_start,
      business_end,
      off_hours_message,
    ],
  );

  await logActivity({
    eventType: 'system',
    payloadSummary: 'Updated AI Auto-Reply settings',
  });

  res.json(sanitizeAiConfigRow(result.rows[0]));
});
