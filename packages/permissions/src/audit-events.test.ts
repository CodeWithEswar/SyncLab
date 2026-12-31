import { describe, expect, it } from 'vitest';
import {
  AUDIT_EVENT_REGISTRY,
  getAuditActionsForCategory,
  getAuditEventDefinition,
  sanitizeAuditMetadata,
} from './audit-events.js';

describe('@synclab/permissions audit event registry', () => {
  it('defines unique IDs matching actual DB/RPC/trigger event names', () => {
    const ids = AUDIT_EVENT_REGISTRY.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('ownership.transferred');
    expect(ids).toContain('member.role_changed');
    expect(ids).toContain('project.created');
    expect(ids).toContain('workspace.created');
    expect(ids).toContain('invitation.accepted');
  });

  it('groups actions accurately by category and formats unknown actions safely', () => {
    expect(getAuditActionsForCategory('project')).toContain('project.created');
    expect(getAuditActionsForCategory('project')).not.toContain('workspace.created');

    const fallback = getAuditEventDefinition('custom.future_event');
    expect(fallback.verb).toBe('performed custom future event');
    expect(fallback.icon).toBe('activity');
  });

  it('strips secrets, emails, tokens, and nested payloads via metadata allowlist', () => {
    const sanitized = sanitizeAuditMetadata({
      name: 'ABCD Test',
      slug: 'abcd-test',
      role: 'admin',
      token: 'secret-token',
      email: 'alice@example.test',
      password: 'hunter2',
      nested: { raw: true },
    });
    expect(sanitized).toEqual({
      name: 'ABCD Test',
      slug: 'abcd-test',
      role: 'admin',
    });
  });
});
