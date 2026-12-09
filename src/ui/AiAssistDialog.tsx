import type { JSX, RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  AUDIENCE_PRESETS,
  type GuideAudience,
} from '../ai/guideAssist.js';
import {
  AI_PROVIDERS,
  type AiConfig,
  type AiProviderId,
  getProviderMeta,
} from '../ai/providers.js';
import { attachDialogLightDismiss } from './dialogUtils.js';

export interface AiAssistDialogProps {
  dialogRef: RefObject<HTMLDialogElement>;
  config: AiConfig;
  busy: boolean;
  hasSelectedStep: boolean;
  hasSteps: boolean;
  onChangeConfig: (next: AiConfig) => void;
  onPolishCurrentStep: () => void;
  onRewriteForAudience: (audience: GuideAudience) => void;
  onDraftFromOutline: (outlineText: string) => void;
}

export function AiAssistDialog({
  dialogRef,
  config,
  busy,
  hasSelectedStep,
  hasSteps,
  onChangeConfig,
  onPolishCurrentStep,
  onRewriteForAudience,
  onDraftFromOutline,
}: AiAssistDialogProps): JSX.Element {
  const [tab, setTab] = useState<'actions' | 'settings'>('actions');
  const [audience, setAudience] = useState<GuideAudience>('it-sop');
  const [outlineText, setOutlineText] = useState<string>('');

  useEffect(() => attachDialogLightDismiss(dialogRef.current), [dialogRef]);

  const meta = getProviderMeta(config.provider);

  const handleProviderChange = (providerId: AiProviderId) => {
    const nextMeta = getProviderMeta(providerId);
    onChangeConfig({
      ...config,
      provider: providerId,
      model: nextMeta.defaultModel,
      baseUrl: nextMeta.defaultBaseUrl,
    });
  };

  return (
    <dialog
      ref={dialogRef}
      class="sg-dialog"
      aria-labelledby="sg-ai-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div class="sg-dialog-head">
        <h1 id="sg-ai-title" class="sg-dialog-title">
          Optional AI Assist ({meta.shortLabel})
        </h1>
        <form method="dialog">
          <button
            type="submit"
            class="sg-btn sg-btn-ghost sg-btn-xs"
            aria-label="Close AI Assist dialog"
          >
            Close
          </button>
        </form>
      </div>

      <div class="sg-dialog-body">
        <div class="sg-segmented sg-dialog-tabs" role="group" aria-label="AI Assist tabs">
          <button
            type="button"
            class={tab === 'actions' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
            aria-pressed={tab === 'actions'}
            onClick={() => setTab('actions')}
          >
            Assist Actions
          </button>
          <button
            type="button"
            class={tab === 'settings' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
            aria-pressed={tab === 'settings'}
            onClick={() => setTab('settings')}
          >
            Provider & Keys
          </button>
        </div>

        <p class="sg-dialog-note">
          Everything works 100% offline without AI. Optional writing help only sends step text
          (never your screenshots), and any API key stays privately in your browser.
        </p>

        {tab === 'actions' ? (
          <div class="sg-ai-actions-stack">
            <div class="sg-ai-card">
              <div class="sg-section-row">
                <strong>1. Polish This Step</strong>
                <button
                  type="button"
                  class="sg-btn sg-btn-primary sg-btn-xs"
                  disabled={busy || !hasSelectedStep}
                  onClick={onPolishCurrentStep}
                >
                  Polish Step
                </button>
              </div>
              <p class="sg-meta-line">
                Makes the current step title and instructions clearer without changing your screenshots or callouts.
              </p>
            </div>

            <div class="sg-ai-card">
              <strong>2. Adapt Whole Guide for Your Audience</strong>
              <p class="sg-meta-line">
                Adjusts tone across all steps while keeping every screenshot, hotspot, and hidden area intact.
              </p>
              <div class="sg-inline-row">
                <select
                  class="sg-select sg-input-full"
                  aria-label="Target audience"
                  value={audience}
                  onChange={e =>
                    setAudience((e.currentTarget as HTMLSelectElement).value as GuideAudience)
                  }
                >
                  {AUDIENCE_PRESETS.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  class="sg-btn sg-btn-sm"
                  disabled={busy || !hasSteps}
                  onClick={() => onRewriteForAudience(audience)}
                >
                  Rewrite
                </button>
              </div>
            </div>

            <div class="sg-ai-card">
              <strong>3. Draft a Guide from Rough Notes</strong>
              <p class="sg-meta-line">
                Paste bullet points or rough process notes to turn them into ready-to-edit steps and checklists.
              </p>
              <textarea
                class="sg-textarea"
                rows={4}
                value={outlineText}
                placeholder={'Approve a Vendor Invoice\n- Open the Finance portal and select Pending Invoices\n- Check the PO number and invoice total\n- Hide vendor bank details before sharing\n- Click Approve for Payment'}
                onInput={e => setOutlineText((e.currentTarget as HTMLTextAreaElement).value)}
              />
              <div class="sg-ai-card-foot">
                <button
                  type="button"
                  class="sg-btn sg-btn-primary sg-btn-sm"
                  disabled={busy || !outlineText.trim()}
                  onClick={() => onDraftFromOutline(outlineText)}
                >
                  Generate Draft Steps
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div class="sg-ai-settings">
            <label class="sg-field">
              <span class="sg-field-label">AI Engine</span>
              <select
                class="sg-select sg-input-full"
                value={config.provider}
                onChange={e =>
                  handleProviderChange(
                    (e.currentTarget as HTMLSelectElement).value as AiProviderId
                  )
                }
              >
                {AI_PROVIDERS.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <p class="sg-meta-line">{meta.hint}</p>

            {meta.needsApiKey ? (
              <label class="sg-field">
                <span class="sg-field-label">API Key (stored locally in browser only)</span>
                <input
                  type="password"
                  class="sg-input"
                  autocomplete="off"
                  placeholder={`Enter your ${meta.shortLabel} API key`}
                  value={config.apiKey}
                  onInput={e =>
                    onChangeConfig({
                      ...config,
                      apiKey: (e.currentTarget as HTMLInputElement).value,
                    })
                  }
                />
              </label>
            ) : null}

            {meta.needsBaseUrl ? (
              <label class="sg-field">
                <span class="sg-field-label">OpenAI-Compatible Base URL</span>
                <input
                  type="url"
                  class="sg-input"
                  value={config.baseUrl}
                  placeholder="http://localhost:11434/v1"
                  onInput={e =>
                    onChangeConfig({
                      ...config,
                      baseUrl: (e.currentTarget as HTMLInputElement).value,
                    })
                  }
                />
              </label>
            ) : null}

            {config.provider !== 'demo' ? (
              <label class="sg-field">
                <span class="sg-field-label">Model ID</span>
                <input
                  type="text"
                  class="sg-input"
                  value={config.model}
                  placeholder={meta.defaultModel}
                  onInput={e =>
                    onChangeConfig({
                      ...config,
                      model: (e.currentTarget as HTMLInputElement).value,
                    })
                  }
                />
              </label>
            ) : null}
          </div>
        )}
      </div>
    </dialog>
  );
}
