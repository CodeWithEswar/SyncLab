import type {
  HandshakeRequest,
  HandshakeResponse,
  PullRequestV1,
  PullResponseV1,
  PushRequestV1,
  PushResponseV1,
} from './schemas.js';

export interface TransportOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly correlationId?: string;
}

/**
 * Framework-independent synchronization transport contract (PRO-020).
 * Actual HTTP push/pull execution arrives in Phases 11–12.
 * Unsupported methods MUST reject with `CAPABILITY_UNSUPPORTED`, never fake success.
 */
export interface SyncTransport {
  handshake(request: HandshakeRequest, options?: TransportOptions): Promise<HandshakeResponse>;
  push(request: PushRequestV1, options?: TransportOptions): Promise<PushResponseV1>;
  pull(request: PullRequestV1, options?: TransportOptions): Promise<PullResponseV1>;
}
