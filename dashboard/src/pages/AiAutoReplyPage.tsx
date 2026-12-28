import { useEffect, useState } from 'react';
import { Bot, Eye, EyeOff, KeyRound, Save, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { AiProvider, AiSettings } from '@/types/automation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

const PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Claude (Anthropic)',
  gemini: 'Google Gemini',
};

const DEFAULT_MODELS_BY_PROVIDER: Record<AiProvider, string[]> = {
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
  anthropic: [
    'claude-3-5-haiku-latest',
    'claude-3-5-sonnet-latest',
    'claude-3-7-sonnet-latest',
    'claude-sonnet-4-20250514',
  ],
  gemini: ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-flash-latest'],
};

function detectProviderFromKey(apiKey: string): AiProvider | null {
  const trimmed = apiKey.trim();
  if (trimmed.startsWith('sk-ant-')) return 'anthropic';
  if (trimmed.startsWith('AIza') || trimmed.startsWith('AQ.')) return 'gemini';
  if (trimmed.startsWith('sk-')) return 'openai';
  return null;
}

export function AiAutoReplyPage() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [newApiKey, setNewApiKey] = useState('');
  const [availableModels, setAvailableModels] = useState<string[]>(
    DEFAULT_MODELS_BY_PROVIDER.openai,
  );
  const [showKey, setShowKey] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.aiConfig
      .get()
      .then((cfg) => {
        setSettings(cfg);
        const provider = cfg.ai_provider ?? 'openai';
        const defaults = DEFAULT_MODELS_BY_PROVIDER[provider];
        setAvailableModels(
          cfg.model_name && !defaults.includes(cfg.model_name)
            ? [cfg.model_name, ...defaults]
            : defaults,
        );
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Failed to load AI settings');
      });
  }, []);

  const handleApiKeyChange = (nextKey: string) => {
    setNewApiKey(nextKey);
    if (!settings) return;
    const detected = detectProviderFromKey(nextKey);
    if (detected && detected !== settings.ai_provider) {
      const nextModels = DEFAULT_MODELS_BY_PROVIDER[detected];
      setAvailableModels(nextModels);
      setSettings({
        ...settings,
        ai_provider: detected,
        model_name: nextModels[0] ?? settings.model_name,
      });
    }
  };

  const handleVerifyAndLoadModels = async () => {
    if (!settings || !newApiKey.trim()) {
      toast.error('Paste a new API key first to verify and load models');
      return;
    }
    setDetecting(true);
    try {
      const res = await api.aiConfig.detectModels(newApiKey.trim());
      const models = res.models.length > 0 ? res.models : DEFAULT_MODELS_BY_PROVIDER[res.provider];
      setAvailableModels(models);
      setSettings({
        ...settings,
        ai_provider: res.provider,
        model_name: models.includes(settings.model_name)
          ? settings.model_name
          : (models[0] ?? settings.model_name),
      });
      toast.success(`Verified ${PROVIDER_LABELS[res.provider]} key (${models.length} models loaded)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to verify API key');
    } finally {
      setDetecting(false);
    }
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await api.aiConfig.update({
        enabled: settings.enabled,
        system_prompt: settings.system_prompt,
        knowledge_base: settings.knowledge_base,
        ai_provider: settings.ai_provider,
        ...(newApiKey.trim() ? { ai_api_key: newApiKey.trim() } : {}),
        model_name: settings.model_name,
        reply_in_groups: settings.reply_in_groups,
        cooldown_seconds: settings.cooldown_seconds,
      });
      setSettings(updated);
      setNewApiKey('');
      toast.success('AI Auto-Reply settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  const detectedProvider = detectProviderFromKey(newApiKey);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">AI Auto-Reply Configuration</h2>
          <p className="text-sm text-muted-foreground">
            Manage your AI provider key, model, response guardrails, and company knowledge base.
          </p>
        </div>
        <Button onClick={() => void handleSave()} disabled={saving}>
          <Save />
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>

      {/* Card 1: AI Provider & Key */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" />
              Provider & API Key
            </CardTitle>
            <CardDescription>
              Paste an OpenAI, Claude, or Gemini key — provider and models are detected automatically.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {settings.has_api_key && (
              <Badge variant="outline" className="font-mono text-xs">
                Saved: {settings.ai_api_key_masked}
              </Badge>
            )}
            <Badge variant={detectedProvider || settings.has_api_key ? 'success' : 'secondary'}>
              {detectedProvider
                ? `Detected: ${PROVIDER_LABELS[detectedProvider]}`
                : PROVIDER_LABELS[settings.ai_provider]}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Input
                id="ai-api-key"
                type={showKey ? 'text' : 'password'}
                placeholder={
                  settings.has_api_key
                    ? 'Leave blank to keep saved key, or paste a new key...'
                    : 'sk-... (OpenAI) | sk-ant-... (Claude) | AIza... (Gemini)'
                }
                value={newApiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                className="pr-10 font-mono text-xs"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-9 w-9"
                onClick={() => setShowKey((prev) => !prev)}
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff /> : <Eye />}
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => void handleVerifyAndLoadModels()}
              disabled={detecting || !newApiKey.trim()}
            >
              <Sparkles />
              {detecting ? 'Detecting...' : 'Verify & Load Models'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Behavior & Guardrails */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bot className="h-4 w-4 text-primary" />
            Behavior & Guardrails
          </CardTitle>
          <CardDescription>
            Control when the AI responds, model selection, and cooldowns.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div>
                <Label htmlFor="ai-enabled" className="cursor-pointer">
                  Enable AI Replies
                </Label>
                <p className="text-xs text-muted-foreground">Respond to incoming DMs</p>
              </div>
              <Switch
                id="ai-enabled"
                checked={settings.enabled}
                onCheckedChange={(checked) => setSettings({ ...settings, enabled: checked })}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-4">
              <div>
                <Label htmlFor="ai-groups" className="cursor-pointer">
                  Reply in Groups
                </Label>
                <p className="text-xs text-muted-foreground">Allow AI in group chats</p>
              </div>
              <Switch
                id="ai-groups"
                checked={settings.reply_in_groups}
                onCheckedChange={(checked) => setSettings({ ...settings, reply_in_groups: checked })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>LLM Model ({PROVIDER_LABELS[settings.ai_provider]})</Label>
              <Select
                value={settings.model_name}
                onValueChange={(value) => setSettings({ ...settings, model_name: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select model" />
                </SelectTrigger>
                <SelectContent>
                  {availableModels.map((model) => (
                    <SelectItem key={model} value={model}>
                      {model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cooldown">Cooldown (seconds)</Label>
              <Input
                id="cooldown"
                type="number"
                min={0}
                value={settings.cooldown_seconds}
                onChange={(e) =>
                  setSettings({ ...settings, cooldown_seconds: Number(e.target.value) || 0 })
                }
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Card 3: Prompt & Knowledge Base */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prompt & Company Knowledge Base</CardTitle>
          <CardDescription>
            Customize your assistant's tone and company facts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="system-prompt">System Prompt</Label>
              <Textarea
                id="system-prompt"
                rows={5}
                value={settings.system_prompt}
                onChange={(e) => setSettings({ ...settings, system_prompt: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="knowledge-base">Company Knowledge Base (FAQs, Hours, Pricing)</Label>
              <Textarea
                id="knowledge-base"
                rows={5}
                value={settings.knowledge_base}
                onChange={(e) => setSettings({ ...settings, knowledge_base: e.target.value })}
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
