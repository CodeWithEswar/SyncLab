import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useApiHealth } from '../hooks/useApiHealth';

describe('useApiHealth', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('transitions to reachable with API version when /health returns status ok', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'ok', version: '0.1.0-test' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const { result } = renderHook(() => useApiHealth('http://localhost:4000'));

    await waitFor(() => {
      expect(result.current.state).toBe('reachable');
    });
    expect(result.current.version).toBe('0.1.0-test');
    expect(result.current.checkedAt).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/health',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('returns the resolved outcome from manual check() and null when superseded', async () => {
    let resolveFirst!: (res: Response) => void;
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok', version: '0.1.0-initial' }), { status: 200 }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok', version: '0.1.0-fresh' }), { status: 200 }),
      );

    const { result } = renderHook(() => useApiHealth('http://localhost:4000'));
    await waitFor(() => expect(result.current.state).toBe('reachable'));

    let firstOutcome: unknown;
    let secondOutcome: unknown;
    await act(async () => {
      const firstPromise = result.current.check();
      const secondPromise = result.current.check();
      resolveFirst(
        new Response(JSON.stringify({ status: 'ok', version: 'stale' }), { status: 200 }),
      );
      [firstOutcome, secondOutcome] = await Promise.all([firstPromise, secondPromise]);
    });

    expect(firstOutcome).toBeNull();
    expect(secondOutcome).toEqual({ state: 'reachable', version: '0.1.0-fresh' });
    expect(result.current.version).toBe('0.1.0-fresh');
  });

  it('transitions to unreachable on non-ok HTTP status and clears stale version', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok', version: '0.1.0-test' }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }));

    const { result } = renderHook(() => useApiHealth('http://localhost:4000'));
    await waitFor(() => expect(result.current.state).toBe('reachable'));

    await act(async () => {
      const outcome = await result.current.check();
      expect(outcome).toEqual({ state: 'unreachable', version: null });
    });
    expect(result.current.state).toBe('unreachable');
    expect(result.current.version).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('transitions to unknown when /health returns unexpected JSON payload', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'degraded' }), { status: 200 }),
    );

    const { result } = renderHook(() => useApiHealth('http://localhost:4000'));
    await waitFor(() => expect(result.current.state).toBe('unknown'));
    expect(result.current.version).toBeNull();
  });

  it('transitions to unreachable when the request times out instead of staying stuck checking', async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    );

    const { result } = renderHook(() => useApiHealth('http://localhost:4000'));
    expect(result.current.state).toBe('checking');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    expect(result.current.state).toBe('unreachable');
    expect(result.current.version).toBeNull();
    expect(result.current.checkedAt).not.toBeNull();
  });

  it('ignores abort errors triggered by component unmount', async () => {
    let abortHandlerCalled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            abortHandlerCalled = true;
            reject(new DOMException('Unmounted', 'AbortError'));
          });
        }),
    );

    const { unmount } = renderHook(() => useApiHealth('http://localhost:4000'));
    unmount();
    expect(abortHandlerCalled).toBe(true);
  });
});
