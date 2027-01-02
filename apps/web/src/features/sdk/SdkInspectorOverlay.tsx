import { useEffect, useState, type ReactNode } from 'react';
import { Dialog, DialogContent, Sheet, SheetContent } from '@synclab/ui';

const DESKTOP_MEDIA_QUERY = '(min-width: 640px)';

function getIsDesktop(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

/**
 * Tracks whether the viewport matches the desktop breakpoint (`>= 640px`).
 * Keeps SSR/test environments safe when `matchMedia` is unavailable.
 */
function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(getIsDesktop);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const update = () => setIsDesktop(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return isDesktop;
}

export interface SdkInspectorOverlayProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: string;
  readonly dialogClassName?: string;
  readonly children: ReactNode;
}

/**
 * Responsive SDK inspector overlay:
 * - Desktop (`>= 640px`): centered pop-up Dialog card.
 * - Mobile (`< 640px`): bottom Sheet drawer.
 */
export function SdkInspectorOverlay({
  open,
  onOpenChange,
  title,
  description,
  dialogClassName = 'w-[min(36rem,calc(100%-2rem))] max-h-[85dvh]',
  children,
}: SdkInspectorOverlayProps) {
  const isDesktop = useIsDesktop();
  const optionalDesc = description ? { description } : {};

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent title={title} {...optionalDesc} className={dialogClassName}>
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" title={title} {...optionalDesc}>
        {children}
      </SheetContent>
    </Sheet>
  );
}
