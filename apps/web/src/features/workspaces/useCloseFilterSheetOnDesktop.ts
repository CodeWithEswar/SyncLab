import { useEffect, useRef } from 'react';

/**
 * Closes a mobile/tablet filter Sheet automatically whenever its trigger container
 * becomes hidden via CSS container/media queries (e.g., resizing from mobile to desktop
 * or collapsing the sidebar so inline desktop filters appear).
 */
export function useCloseFilterSheetOnDesktop(open: boolean, onClose: () => void) {
  const triggerContainerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;

    const checkHidden = () => {
      const el = triggerContainerRef.current;
      if (!el) return;
      if (window.getComputedStyle(el).display === 'none') {
        onCloseRef.current();
      }
    };

    checkHidden();
    window.addEventListener('resize', checkHidden);

    let observer: ResizeObserver | undefined;
    const parent = triggerContainerRef.current?.parentElement;
    if (typeof ResizeObserver !== 'undefined' && parent) {
      observer = new ResizeObserver(checkHidden);
      observer.observe(parent);
    }

    return () => {
      window.removeEventListener('resize', checkHidden);
      observer?.disconnect();
    };
  }, [open]);

  return triggerContainerRef;
}
