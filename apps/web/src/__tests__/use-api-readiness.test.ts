import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useApiReadiness } from '../hooks/useApiReadiness';

describe('useApiReadiness', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('parses ready dependency checks from GET /ready', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: 'ready',
          service: 'synclab-api',
          version: '0.1.0',
          timestamp: '2026-12-30T19:00:00.000Z',
          checks: {
            runtime: { status: 'ready', required: true, detail: 'HTTP runtime initialized.' },
            database: {
              status: 'ready',
              required: false,
              detail:
                'User-scoped Supabase profile repository initialized (connection unverified).',
            },
            postgres: {
              status: 'not_configured',
              required: false,
              detail: 'DATABASE_URL is not configured.',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { result } = renderHook(() => useApiReadiness('http://localhost:4000'));

    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.checks?.['postgres']?.status).toBe('not_configured');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/ready',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('handles HTTP 503 not_ready responses cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: 'not_ready',
          service: 'synclab-api',
          version: '0.1.0',
          timestamp: '2026-12-30T19:00:00.000Z',
          checks: {
            runtime: { status: 'unavailable', required: true, detail: 'Server is shutting down.' },
          },
        }),
        { status: 503 },
      ),
    );

    const { result } = renderHook(() => useApiReadiness('http://localhost:4000'));
    await waitFor(() => expect(result.current.state).toBe('not_ready'));
    expect(result.current.checks?.['runtime']?.status).toBe('unavailable');
  });

  it('transitions to unknown when payload fails schema validation', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
    );

    const { result } = renderHook(() => useApiReadiness('http://localhost:4000'));
    await waitFor(() => expect(result.current.state).toBe('unknown'));
    expect(result.current.checks).toBeNull();
  });

  it('transitions to unreachable on timeout instead of staying stuck checking', async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const { result } = renderHook(() => useApiReadiness('http://localhost:4000'));
    expect(result.current.state).toBe('checking');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    expect(result.current.state).toBe('unreachable');
    expect(result.current.checks).toBeNull();
  });
});
