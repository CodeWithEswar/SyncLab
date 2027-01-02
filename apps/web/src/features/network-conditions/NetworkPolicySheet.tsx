import { useEffect, useState } from 'react';
import {
  NETWORK_PRESETS_V1,
  validateNetworkPolicy,
  type NetworkConditionPolicy,
} from '@synclab/core';
import {
  Accordion,
  Alert,
  Button,
  FieldLabel,
  FormField,
  Input,
  Select,
  Sheet,
  SheetContent,
  Switch,
} from '@synclab/ui';
import { buildPolicyFromPreset } from './network-policy-store';

export interface NetworkPolicySheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly mode?: 'lab' | 'project';
  readonly deviceLabel: string;
  readonly effectivePolicy: NetworkConditionPolicy;
  readonly canSaveCloud?: boolean;
  readonly saving?: boolean;
  readonly saveError?: string | null;
  readonly onApply: (policy: NetworkConditionPolicy) => void;
  readonly onSaveCloud?: (policy: NetworkConditionPolicy) => Promise<void>;
}

const PRESET_OPTIONS = [
  ...NETWORK_PRESETS_V1.map((p) => ({ value: p.presetId, label: p.name })),
  { value: 'custom', label: 'Custom policy' },
];

function matchPresetId(policy: NetworkConditionPolicy): string {
  const match = NETWORK_PRESETS_V1.find(
    (p) =>
      p.blackout === policy.blackout &&
      p.outbound.baseLatencyMs === policy.outbound.baseLatencyMs &&
      p.outbound.jitterMs === policy.outbound.jitterMs &&
      p.outbound.lossProbability === policy.outbound.lossProbability &&
      p.inbound.lossProbability === policy.inbound.lossProbability &&
      p.outbound.bandwidthKbps === policy.outbound.bandwidthKbps,
  );
  return match?.presetId ?? 'custom';
}

/**
 * Responsive configuration Sheet separating unapplied draft changes from the
 * effective runtime policy (changes never take effect until Apply policy is clicked).
 */
export function NetworkPolicySheet({
  open,
  onOpenChange,
  mode = 'lab',
  deviceLabel,
  effectivePolicy,
  canSaveCloud = false,
  saving = false,
  saveError = null,
  onApply,
  onSaveCloud,
}: NetworkPolicySheetProps) {
  const [draft, setDraft] = useState<NetworkConditionPolicy>(effectivePolicy);
  const [presetId, setPresetId] = useState<string>(() => matchPresetId(effectivePolicy));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(effectivePolicy);
      setPresetId(matchPresetId(effectivePolicy));
      setError(null);
    }
  }, [effectivePolicy, open]);

  const handlePresetChange = (nextPresetId: string) => {
    setPresetId(nextPresetId);
    setError(null);
    if (nextPresetId === 'custom') return;
    setDraft(buildPolicyFromPreset(nextPresetId, effectivePolicy.deviceId, draft.seed));
  };

  const updateDraft = (updater: (prev: NetworkConditionPolicy) => NetworkConditionPolicy) => {
    setError(null);
    setDraft((prev) => {
      const next = updater(prev);
      setPresetId(matchPresetId(next));
      return next;
    });
  };

  const handleSubmit = () => {
    try {
      const validated = validateNetworkPolicy(draft);
      setError(null);
      onApply(validated);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid network policy configuration.');
    }
  };

  const handleSaveCloud = async () => {
    if (!onSaveCloud || saving) return;
    try {
      const validated = validateNetworkPolicy(draft);
      setError(null);
      await onSaveCloud(validated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid network policy configuration.');
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        title="Configure network policy"
        description={
          mode === 'project'
            ? `Draft settings for ${deviceLabel}. Apply temporarily for runtime memory only, or save to project storage.`
            : `Draft settings for ${deviceLabel}. Changes apply in browser runtime memory only.`
        }
        className="w-full max-w-lg"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                const reset = buildPolicyFromPreset('ideal', effectivePolicy.deviceId, draft.seed);
                setDraft({ ...reset, enabled: false });
                setPresetId('ideal');
                setError(null);
              }}
            >
              Reset draft
            </Button>
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="secondary" disabled={saving} onClick={handleSubmit}>
                Apply temporarily
              </Button>
              {mode === 'project' && canSaveCloud && onSaveCloud ? (
                <Button
                  size="sm"
                  loading={saving}
                  loadingText="Saving…"
                  onClick={() => void handleSaveCloud()}
                >
                  Save to project
                </Button>
              ) : null}
            </div>
          </div>
        }
      >
        <div className="min-w-0 space-y-5">
          {error || saveError ? (
            <Alert tone="danger" title="Policy rejected" description={error ?? saveError ?? ''} />
          ) : null}

          <FormField>
            <FieldLabel htmlFor="sheet-net-preset">Network preset</FieldLabel>
            <Select
              id="sheet-net-preset"
              value={presetId}
              onValueChange={handlePresetChange}
              options={PRESET_OPTIONS}
            />
          </FormField>

          <div className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--foreground)]">Enable fault policy</p>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Applies simulated transport conditions to {deviceLabel}.
                </p>
              </div>
              <Switch
                aria-label="Enable fault policy"
                checked={draft.enabled}
                onCheckedChange={(checked) => updateDraft((p) => ({ ...p, enabled: checked }))}
              />
            </label>
            <div className="border-t border-[var(--border)]/70 pt-3">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--foreground)]">Complete blackout</p>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Blocks outbound dispatches while preserving local mutations.
                  </p>
                </div>
                <Switch
                  aria-label="Complete blackout"
                  checked={draft.blackout}
                  onCheckedChange={(checked) =>
                    updateDraft((p) => ({ ...p, blackout: checked, enabled: checked ? true : p.enabled }))
                  }
                />
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="sheet-net-latency">Base latency (ms)</FieldLabel>
              <Input
                id="sheet-net-latency"
                type="number"
                min={0}
                max={30000}
                value={String(draft.outbound.baseLatencyMs)}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    outbound: {
                      ...p.outbound,
                      baseLatencyMs: Number.parseInt(e.target.value || '0', 10),
                    },
                  }))
                }
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="sheet-net-jitter">Jitter (ms)</FieldLabel>
              <Input
                id="sheet-net-jitter"
                type="number"
                min={0}
                max={10000}
                value={String(draft.outbound.jitterMs)}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    outbound: {
                      ...p.outbound,
                      jitterMs: Number.parseInt(e.target.value || '0', 10),
                    },
                  }))
                }
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="sheet-net-req-loss">Request loss (%)</FieldLabel>
              <Input
                id="sheet-net-req-loss"
                type="number"
                min={0}
                max={100}
                value={String(Math.round(draft.outbound.lossProbability * 100))}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    outbound: {
                      ...p.outbound,
                      lossProbability: Number.parseFloat(e.target.value || '0') / 100,
                    },
                  }))
                }
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="sheet-net-res-loss">Response loss (%)</FieldLabel>
              <Input
                id="sheet-net-res-loss"
                type="number"
                min={0}
                max={100}
                value={String(Math.round(draft.inbound.lossProbability * 100))}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    inbound: {
                      ...p.inbound,
                      lossProbability: Number.parseFloat(e.target.value || '0') / 100,
                    },
                  }))
                }
              />
            </FormField>
          </div>

          <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-4 [&>*]:border-b-0">
            <Accordion title="Advanced transport parameters" variant="settings">
              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                <FormField>
                  <FieldLabel htmlFor="sheet-net-bw">Bandwidth limit (kbps)</FieldLabel>
                  <Input
                    id="sheet-net-bw"
                    type="number"
                    min={8}
                    max={1000000}
                    placeholder="Unlimited"
                    value={draft.outbound.bandwidthKbps === null ? '' : String(draft.outbound.bandwidthKbps)}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        outbound: {
                          ...p.outbound,
                          bandwidthKbps: e.target.value === '' ? null : Number.parseInt(e.target.value, 10),
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="sheet-net-dup">Duplicate delivery (%)</FieldLabel>
                  <Input
                    id="sheet-net-dup"
                    type="number"
                    min={0}
                    max={100}
                    value={String(Math.round(draft.outbound.duplicateProbability * 100))}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        outbound: {
                          ...p.outbound,
                          duplicateProbability: Number.parseFloat(e.target.value || '0') / 100,
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="sheet-net-copies">Max extra copies (0–5)</FieldLabel>
                  <Input
                    id="sheet-net-copies"
                    type="number"
                    min={0}
                    max={5}
                    value={String(draft.outbound.maxAdditionalCopies)}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        outbound: {
                          ...p.outbound,
                          maxAdditionalCopies: Number.parseInt(e.target.value || '0', 10),
                        },
                      }))
                    }
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="sheet-net-clock">Replica clock skew (ms)</FieldLabel>
                  <Input
                    id="sheet-net-clock"
                    type="number"
                    min={-86400000}
                    max={86400000}
                    value={String(draft.clockOffsetMs)}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        clockOffsetMs: Number.parseInt(e.target.value || '0', 10),
                      }))
                    }
                  />
                </FormField>
                <FormField className="sm:col-span-2">
                  <FieldLabel htmlFor="sheet-net-seed">Deterministic seed</FieldLabel>
                  <Input
                    id="sheet-net-seed"
                    value={draft.seed}
                    maxLength={128}
                    onChange={(e) => updateDraft((p) => ({ ...p, seed: e.target.value }))}
                  />
                </FormField>
              </div>
            </Accordion>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
