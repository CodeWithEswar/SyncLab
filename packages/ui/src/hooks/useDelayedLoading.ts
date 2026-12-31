import { useEffect, useState } from 'react';

/**
 * Delays showing non-critical loading indicators so fast operations never flicker.
 * Never delays rendering actual content once ready.
 */
export function useDelayedLoading(loading: boolean, delayMs = 150): boolean {
  const [visible, setVisible] = useState(loading && delayMs <= 0);

  useEffect(() => {
    if (!loading) {
      setVisible(false);
      return undefined;
    }
    if (delayMs <= 0) {
      setVisible(true);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, loading]);

  return loading ? visible : false;
}
