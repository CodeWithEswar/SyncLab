import type { FastifyBaseLogger } from 'fastify';
import type { SupabaseClient } from '@supabase/supabase-js';

export type SecurityEventOutcome = 'success' | 'denied' | 'failure';

/**
 * Strictly minimal application-observed security event metadata.
 * Never include tokens, OAuth codes, passwords, or full request bodies.
 */
export interface SecurityEvent {
  readonly eventType: string;
  readonly actorId?: string;
  readonly requestId: string;
  readonly outcome: SecurityEventOutcome;
  readonly occurredAt: string;
  readonly resourceType?: string;
  readonly resourceId?: string;
}

export interface SecurityEventInput {
  readonly eventType: string;
  readonly actorId?: string;
  readonly requestId: string;
  readonly outcome: SecurityEventOutcome;
  readonly resourceType?: string;
  readonly resourceId?: string;
}

export interface SecurityEventRecorder {
  record: (event: SecurityEventInput) => void;
}

/**
 * Structured security event recorder emitting sanitized logs via pino and
 * optionally persisting minimal rows into `public.security_events` when a
 * privileged server client is explicitly configured.
 */
export class DefaultSecurityEventRecorder implements SecurityEventRecorder {
  private readonly logger: FastifyBaseLogger;
  private readonly privilegedClient: SupabaseClient | null;

  constructor(logger: FastifyBaseLogger, privilegedClient: SupabaseClient | null = null) {
    this.logger = logger;
    this.privilegedClient = privilegedClient;
  }

  public record(input: SecurityEventInput): void {
    const event: SecurityEvent = {
      eventType: input.eventType.slice(0, 80),
      requestId: input.requestId.slice(0, 128),
      outcome: input.outcome,
      occurredAt: new Date().toISOString(),
      ...(input.actorId ? { actorId: input.actorId } : {}),
      ...(input.resourceType ? { resourceType: input.resourceType.slice(0, 40) } : {}),
      ...(input.resourceId ? { resourceId: input.resourceId.slice(0, 128) } : {}),
    };

    if (event.outcome === 'success') {
      this.logger.info({ securityEvent: event }, 'Security event recorded');
    } else {
      this.logger.warn({ securityEvent: event }, 'Security event recorded');
    }

    if (this.privilegedClient) {
      void this.privilegedClient
        .from('security_events')
        .insert({
          event_type: event.eventType,
          actor_id: event.actorId ?? null,
          request_id: event.requestId,
          outcome: event.outcome,
          resource_type: event.resourceType ?? null,
          resource_id: event.resourceId ?? null,
          occurred_at: event.occurredAt,
        })
        .then(({ error }) => {
          if (error) {
            this.logger.error(
              { err: error, eventType: event.eventType },
              'Failed to persist security event',
            );
          }
        });
    }
  }
}
