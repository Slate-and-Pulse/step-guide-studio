export type AiProviderId =
  | 'demo'
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'openrouter'
  | 'ollama';

export interface AiConfig {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface AiProviderMeta {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  defaultModel: string;
  defaultBaseUrl: string;
  needsApiKey: boolean;
  needsBaseUrl: boolean;
  hint: string;
}

export const AI_PROVIDERS: readonly AiProviderMeta[] = [
  {
    id: 'demo',
    label: 'Demo Mode (Offline)',
    shortLabel: 'Demo',
    defaultModel: 'offline-demo',
    defaultBaseUrl: '',
    needsApiKey: false,
    needsBaseUrl: false,
    hint: 'Deterministic offline assistant - zero network calls or API keys needed.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (BYOK)',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-2.5-flash',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    needsApiKey: true,
    needsBaseUrl: false,
    hint: 'Direct browser call to Gemini API (free personal tier available).',
  },
  {
    id: 'openai',
    label: 'OpenAI (BYOK)',
    shortLabel: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
    needsApiKey: true,
    needsBaseUrl: false,
    hint: 'Direct browser call to OpenAI Chat Completions API.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude (BYOK)',
    shortLabel: 'Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    needsApiKey: true,
    needsBaseUrl: false,
    hint: 'Direct browser call to Anthropic Messages API.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (BYOK)',
    shortLabel: 'OpenRouter',
    defaultModel: 'google/gemini-2.5-flash',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    needsApiKey: true,
    needsBaseUrl: false,
    hint: 'Access 100+ models with one key via OpenRouter.',
  },
  {
    id: 'ollama',
    label: 'Local Ollama / LM Studio',
    shortLabel: 'Ollama',
    defaultModel: 'llama3.2',
    defaultBaseUrl: 'http://localhost:11434/v1',
    needsApiKey: false,
    needsBaseUrl: true,
    hint: '100% local LLM via OpenAI-compatible endpoint (enable OLLAMA_ORIGINS for browser access).',
  },
];

const AI_CONFIG_STORAGE_KEY = 'step-guide-studio:ai-config-v1';

export function getProviderMeta(providerId: AiProviderId): AiProviderMeta {
  return AI_PROVIDERS.find(p => p.id === providerId) ?? AI_PROVIDERS[0]!;
}

export function createDefaultAiConfig(provider: AiProviderId = 'demo'): AiConfig {
  const meta = getProviderMeta(provider);
  return {
    provider: meta.id,
    apiKey: '',
    model: meta.defaultModel,
    baseUrl: meta.defaultBaseUrl,
  };
}

export function loadLocalAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return createDefaultAiConfig('demo');
    const parsed = JSON.parse(raw) as Partial<AiConfig>;
    const meta = getProviderMeta((parsed.provider as AiProviderId) ?? 'demo');
    return {
      provider: meta.id,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : meta.defaultModel,
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : meta.defaultBaseUrl,
    };
  } catch {
    return createDefaultAiConfig('demo');
  }
}

export function saveLocalAiConfig(config: AiConfig): void {
  try {
    localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage failures in restricted browser modes
  }
}

export interface TextCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}

export async function completeTextWithProvider(
  config: AiConfig,
  req: TextCompletionRequest
): Promise<string> {
  const meta = getProviderMeta(config.provider);
  const model = config.model.trim() || meta.defaultModel;
  const maxTokens = req.maxTokens ?? 1400;

  if (config.provider === 'demo') {
    throw new Error('Demo provider should be handled deterministically by guideAssist.');
  }

  if (meta.needsApiKey && !config.apiKey.trim()) {
    throw new Error(`Please add your ${meta.label} API key in AI Assist settings first.`);
  }

  if (config.provider === 'gemini') {
    const base = (config.baseUrl.trim() || meta.defaultBaseUrl).replace(/\/+$/, '');
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: req.userPrompt }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: maxTokens,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini API error (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini returned an empty response.');
    return text;
  }

  if (config.provider === 'anthropic') {
    const base = (config.baseUrl.trim() || meta.defaultBaseUrl).replace(/\/+$/, '');
    const res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0.3,
        system: req.systemPrompt,
        messages: [{ role: 'user', content: req.userPrompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(`Anthropic API error (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = data.content?.find(c => c.type === 'text')?.text;
    if (!text) throw new Error('Anthropic returned an empty response.');
    return text;
  }

  // OpenAI, OpenRouter, and Ollama / LM Studio (OpenAI-compatible)
  const base = (config.baseUrl.trim() || meta.defaultBaseUrl).replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  if (config.provider === 'openrouter') {
    headers['X-Title'] = 'Step Guide Studio';
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: req.systemPrompt },
        { role: 'user', content: req.userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`${meta.shortLabel} API error (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error(`${meta.shortLabel} returned an empty response.`);
  return text;
}
