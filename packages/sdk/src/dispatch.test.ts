import { it, expect, vi } from 'vitest';
import { createDispatcher } from './dispatch.js';
const url = 'https://sync.example.invalid/v1/sync/push';
const body = JSON.stringify({ operationId: crypto.randomUUID() });
it('replays the same bytes after Retry-After and stops at a permanent error', async () => {
  vi.useFakeTimers();
  try {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    const run = createDispatcher(fetchImpl, 3)(url, { body }, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await run).status).toBe(403);
    expect(fetchImpl.mock.calls.map((c) => c[1]?.body)).toEqual([body, body]);
  } finally {
    vi.useRealTimers();
  }
});
it('protects the service across cycles and avoids ambiguous push replay', async () => {
  const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error('connection lost'));
  const dispatch = createDispatcher(fetchImpl, 2);
  for (let i = 0; i < 5; i++)
    await expect(dispatch(url, { body }, new AbortController().signal)).rejects.toThrow(
      'connection lost',
    );
  await expect(dispatch(url, { body }, new AbortController().signal)).rejects.toMatchObject({
    code: 'NETWORK_UNAVAILABLE',
  });
  expect(fetchImpl).toHaveBeenCalledTimes(5);
});
it('cancels pending backoff and releases timers', async () => {
  vi.useFakeTimers();
  try {
    const control = new AbortController();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 503, headers: { 'Retry-After': '4' } }));
    const run = createDispatcher(fetchImpl, 2)(url, { body }, control.signal);
    await vi.advanceTimersByTimeAsync(10);
    control.abort();
    await expect(run).rejects.toMatchObject({ code: 'OPERATION_CANCELLED' });
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
