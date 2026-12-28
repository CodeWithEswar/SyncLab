import { useCallback, useEffect, useRef, useState } from 'react';

export type CopyStatus = 'idle' | 'copied' | 'error';

export interface UseCopyToClipboardResult {
  readonly status: CopyStatus;
  readonly copy: (text: string) => Promise<boolean>;
  readonly reset: () => void;
}

/**
 * Clipboard helper that reports success only after the async write resolves
 * and handles permission failures gracefully without throwing unhandled rejections.
 */
export function useCopyToClipboard(resetAfterMs = 1800): UseCopyToClipboardResult {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearResetTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearResetTimer();
    setStatus('idle');
  }, [clearResetTimer]);

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      clearResetTimer();
      try {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
          setStatus('error');
          return false;
        }
        await navigator.clipboard.writeText(text);
        setStatus('copied');
        timerRef.current = setTimeout(() => setStatus('idle'), resetAfterMs);
        return true;
      } catch {
        setStatus('error');
        timerRef.current = setTimeout(() => setStatus('idle'), resetAfterMs);
        return false;
      }
    },
    [clearResetTimer, resetAfterMs],
  );

  useEffect(() => clearResetTimer, [clearResetTimer]);

  return { status, copy, reset };
}
