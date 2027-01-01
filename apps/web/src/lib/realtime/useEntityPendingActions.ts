import { useCallback, useRef, useState } from 'react';

export interface PendingEntityAction<TAction extends string = string> {
  readonly entityId: string;
  readonly action: TAction;
}

/**
 * Reusable entity-scoped asynchronous mutation tracker.
 *
 * Guarantees:
 * - Scopes loading feedback strictly to the affected `entityId` (archiving
 *   Project A never displays a spinner on Project B).
 * - Blocks duplicate or conflicting actions against the same `entityId`.
 * - Synchronous ref guard prevents rapid double-clicks inside the same tick
 *   before React re-renders.
 * - Releases pending state reliably on success, failure, or cancellation.
 */
export function useEntityPendingActions<TAction extends string = string>() {
  const activeRef = useRef<Map<string, TAction>>(new Map());
  const [activeMap, setActiveMap] = useState<ReadonlyMap<string, TAction>>(() => new Map());

  const run = useCallback(
    async <TResult>(
      entityId: string,
      action: TAction,
      task: () => Promise<TResult>,
    ): Promise<TResult | undefined> => {
      if (activeRef.current.has(entityId)) return undefined;
      activeRef.current.set(entityId, action);
      setActiveMap(new Map(activeRef.current));
      try {
        return await task();
      } finally {
        activeRef.current.delete(entityId);
        setActiveMap(new Map(activeRef.current));
      }
    },
    [],
  );

  const isEntityBusy = useCallback((entityId: string) => activeMap.has(entityId), [activeMap]);

  const isActionPending = useCallback(
    (entityId: string, action: TAction) => activeMap.get(entityId) === action,
    [activeMap],
  );

  const getPendingAction = useCallback(
    (entityId: string): TAction | undefined => activeMap.get(entityId),
    [activeMap],
  );

  return { run, isEntityBusy, isActionPending, getPendingAction, anyBusy: activeMap.size > 0 };
}
