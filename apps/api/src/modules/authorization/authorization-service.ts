import {
  evaluateAuthorization,
  type AuthorizationDecision,
  type AuthorizationRequest,
} from '@synclab/permissions';
import { AppError } from '../../errors.js';
import type { SecurityEventRecorder } from '../security-events/security-event-recorder.js';

/**
 * Centralized deny-by-default server authorization service.
 * Records security events whenever an action is denied.
 */
export class AuthorizationService {
  private readonly eventRecorder: SecurityEventRecorder;

  constructor(eventRecorder: SecurityEventRecorder) {
    this.eventRecorder = eventRecorder;
  }

  public evaluate(request: AuthorizationRequest): AuthorizationDecision {
    return evaluateAuthorization(request);
  }

  public assertAllowed(requestId: string, request: AuthorizationRequest): void {
    const decision = this.evaluate(request);
    if (!decision.allowed) {
      this.eventRecorder.record({
        eventType: 'authz.denied',
        requestId,
        outcome: 'denied',
        resourceType: request.resourceType,
        ...(request.actorId ? { actorId: request.actorId } : {}),
        ...(request.resourceId ? { resourceId: request.resourceId } : {}),
      });
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
    }
  }
}
