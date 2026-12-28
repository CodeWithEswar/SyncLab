import { describe, expect, it } from 'vitest';
import { REQUIRED_DATA_FOUNDATION_TABLES } from './index.js';

describe('@synclab/database-types', () => {
  it('lists unique, non-empty required Phase 04–06 tables for readiness diagnostics', () => {
    const unique = new Set(REQUIRED_DATA_FOUNDATION_TABLES);
    expect(unique.size).toBe(REQUIRED_DATA_FOUNDATION_TABLES.length);
    expect(unique.has('projects')).toBe(true);
    expect(unique.has('collections')).toBe(true);
    expect(unique.has('records')).toBe(true);
    expect(unique.has('record_versions')).toBe(true);
    expect(unique.has('change_log')).toBe(true);
    expect(unique.has('project_change_cursors')).toBe(true);
    expect(unique.has('idempotency_keys')).toBe(true);
    expect(unique.has('sync_checkpoints')).toBe(true);
    expect(unique.has('sync_conflicts')).toBe(true);
    expect(unique.has('simulation_runs')).toBe(true);
    expect(unique.has('benchmark_results')).toBe(true);
  });
});
