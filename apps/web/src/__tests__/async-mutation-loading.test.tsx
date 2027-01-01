import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AlertDialog, AlertDialogContent, AlertDialogTrigger, Button } from '@synclab/ui';
import { useEntityPendingActions } from '../lib/realtime/useEntityPendingActions';
import { useState } from 'react';

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function DelayedArchiveHarness({ execute }: { readonly execute: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await execute();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setPending(false);
    }
  };

  return (
    <div>
      {error ? (
        <p role="alert" className="mt-2">
          {error}
        </p>
      ) : null}
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (next || !pending) setOpen(next);
        }}
      >
        <AlertDialogTrigger asChild>
          <Button loading={pending} loadingText="Archiving…">
            Archive
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent
          title="Archive project?"
          description="Members keep read access until restored."
          confirmLabel="Archive project"
          loadingText="Archiving…"
          loading={pending}
          preventCloseOnConfirm
          onConfirm={() => void handleConfirm()}
        />
      </AlertDialog>
    </div>
  );
}

describe('Global async action loading & lifecycle reliability', () => {
  it('shows spinner + loadingText, sets aria-busy, disables duplicate clicks, and restores label', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button loading={false} loadingText="Deleting…" onClick={onClick}>
        Delete project
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Delete project' });
    expect(button).not.toHaveAttribute('aria-busy');

    rerender(
      <Button loading loadingText="Deleting…" onClick={onClick}>
        Delete project
      </Button>,
    );

    const busyBtn = screen.getByRole('button', { name: /Deleting…/i });
    expect(busyBtn).toBeDisabled();
    expect(busyBtn).toHaveAttribute('aria-busy', 'true');
    await user.click(busyBtn);
    expect(onClick).not.toHaveBeenCalled();

    rerender(
      <Button loading={false} loadingText="Deleting…" onClick={onClick}>
        Delete project
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Delete project' })).toBeEnabled();
  });

  it('keeps AlertDialog open during delayed request, blocks Escape & Cancel, and closes only on success', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<undefined>();
    const execute = vi.fn(() => deferred.promise.then(() => undefined));

    render(<DelayedArchiveHarness execute={execute} />);

    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Archive project' }));
    expect(execute).toHaveBeenCalledTimes(1);

    // Dialog remains open with spinner + Archiving… and disabled Cancel.
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: /Archiving…/i });
    expect(confirmBtn).toBeDisabled();
    expect(confirmBtn).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    // Escape key must not dismiss while pending.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    // Resolve backend mutation -> dialog closes cleanly.
    await act(async () => {
      deferred.resolve(undefined);
      await deferred.promise;
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('restores controls and keeps dialog open when the backend request fails', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<undefined>();
    const execute = vi.fn(() => deferred.promise.then(() => undefined));

    render(<DelayedArchiveHarness execute={execute} />);

    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await user.click(screen.getByRole('button', { name: 'Archive project' }));
    expect(screen.getByRole('button', { name: /Archiving…/i })).toBeDisabled();

    await act(async () => {
      deferred.reject(new Error('Network timeout'));
      await deferred.promise.catch(() => undefined);
    });

    // Dialog stays open for safe retry, controls restored, error shown.
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive project' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getByRole('alert', { hidden: true })).toHaveTextContent('Network timeout');
  });

  it('scopes pending state strictly per entity and blocks conflicting actions on the same entity', async () => {
    const { result } = renderHook(() => useEntityPendingActions<'archive' | 'delete'>());
    const deferredA = createDeferred<string>();
    const conflictFn = vi.fn(async () => 'should-not-run');
    const unrelatedFn = vi.fn(async () => 'ok-b');

    let firstPromise!: Promise<string | undefined>;
    act(() => {
      firstPromise = result.current.run('proj-a', 'archive', () => deferredA.promise);
    });

    expect(result.current.isActionPending('proj-a', 'archive')).toBe(true);
    expect(result.current.isEntityBusy('proj-b')).toBe(false);

    // Conflicting delete on proj-a is synchronously rejected.
    let conflictResult: string | undefined;
    await act(async () => {
      conflictResult = await result.current.run('proj-a', 'delete', conflictFn);
    });
    expect(conflictResult).toBeUndefined();
    expect(conflictFn).not.toHaveBeenCalled();

    // Unrelated proj-b can execute concurrently.
    let unrelatedResult: string | undefined;
    await act(async () => {
      unrelatedResult = await result.current.run('proj-b', 'delete', unrelatedFn);
    });
    expect(unrelatedResult).toBe('ok-b');
    expect(unrelatedFn).toHaveBeenCalledTimes(1);

    await act(async () => {
      deferredA.resolve('archived-a');
      await firstPromise;
    });
    expect(result.current.isEntityBusy('proj-a')).toBe(false);
    expect(result.current.anyBusy).toBe(false);
  });
});
