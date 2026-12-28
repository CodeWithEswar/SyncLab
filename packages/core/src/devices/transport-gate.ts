import type { DeviceTransportDimension } from './contracts.js';

export type TransportGateOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly reason: 'isolated_before_dispatch' | 'isolated_in_flight' | 'transport_error';
      readonly possiblyDispatched: boolean;
      readonly message: string;
    };

/**
 * Composable device-scoped transport isolation gate (`DEV-020`–`DEV-022`).
 *
 * Isolation affects ONLY the owning virtual device — never browser `navigator.onLine`
 * or sibling devices. Never fabricates successful server responses.
 * Extension point for Phase 23 network failure injection.
 */
export class DeviceTransportGate {
  private mode: DeviceTransportDimension;
  private readonly activeControllers = new Set<AbortController>();

  constructor(
    public readonly deviceId: string,
    initialMode: DeviceTransportDimension = 'enabled',
  ) {
    this.mode = initialMode;
  }

  public getMode(): DeviceTransportDimension {
    return this.mode;
  }

  public isolate(): void {
    this.mode = 'isolated';
    for (const ctrl of this.activeControllers) {
      ctrl.abort();
    }
    this.activeControllers.clear();
  }

  public enable(): void {
    this.mode = 'enabled';
  }

  public async execute<T>(
    fn: (signal: AbortSignal) => Promise<T>,
  ): Promise<TransportGateOutcome<T>> {
    if (this.mode === 'isolated') {
      return {
        ok: false,
        reason: 'isolated_before_dispatch',
        possiblyDispatched: false,
        message: `Device "${this.deviceId}" transport is intentionally isolated.`,
      };
    }

    const controller = new AbortController();
    this.activeControllers.add(controller);
    try {
      const value = await fn(controller.signal);
      return { ok: true, value };
    } catch (err) {
      if (controller.signal.aborted || this.getMode() === 'isolated') {
        return {
          ok: false,
          reason: 'isolated_in_flight',
          possiblyDispatched: true,
          message:
            'Device was isolated while request may have been in flight; outcome is uncertain and must be reconciled via receipt lookup (DEV-021, DEV-022).',
        };
      }
      return {
        ok: false,
        reason: 'transport_error',
        possiblyDispatched: true,
        message: err instanceof Error ? err.message : 'Transport request failed.',
      };
    } finally {
      this.activeControllers.delete(controller);
    }
  }
}
