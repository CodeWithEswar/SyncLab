import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  DialogTitle,
  Icon,
} from '@synclab/ui';

export interface DocsImagePreviewProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly src: string;
  readonly alt: string;
  readonly caption?: string | undefined;
  readonly naturalWidth?: number | undefined;
  readonly naturalHeight?: number | undefined;
  readonly returnFocusRef?: RefObject<HTMLElement | null> | undefined;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

/**
 * Accessible fullscreen lightbox preview for zoomable documentation images.
 * Supports button + keyboard zooming (+/-, 0), bounded pointer/touch panning,
 * Escape dismissal, and focus restoration via @synclab/ui Dialog primitives.
 */
export function DocsImagePreview({
  open,
  onOpenChange,
  src,
  alt,
  caption,
  naturalWidth,
  naturalHeight,
  returnFocusRef,
}: DocsImagePreviewProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [failed, setFailed] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setFailed(false);
    }
  }, [open, src]);

  const clampZoom = useCallback(
    (next: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(next.toFixed(2)))),
    [],
  );

  const clampOffset = useCallback((x: number, y: number, scale: number) => {
    const limit = Math.max(0, (scale - 1) * 420);
    return {
      x: Math.min(limit, Math.max(-limit, x)),
      y: Math.min(limit, Math.max(-limit, y)),
    };
  }, []);

  const zoomIn = useCallback(() => {
    setZoom((prev) => clampZoom(prev + ZOOM_STEP));
  }, [clampZoom]);

  const zoomOut = useCallback(() => {
    setZoom((prev) => {
      const next = clampZoom(prev - ZOOM_STEP);
      setOffset((o) => clampOffset(o.x, o.y, next));
      return next;
    });
  }, [clampOffset, clampZoom]);

  const resetView = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomIn();
    } else if (event.key === '-') {
      event.preventDefault();
      zoomOut();
    } else if (event.key === '0') {
      event.preventDefault();
      resetView();
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: offset.x,
      origY: offset.y,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom));
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="ui-drawer-overlay fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
        <DialogRawContent
          onKeyDown={handleKeyDown}
          onCloseAutoFocus={(event) => {
            if (returnFocusRef?.current) {
              event.preventDefault();
              returnFocusRef.current.focus();
            }
          }}
          className="ui-modal fixed inset-3 z-[var(--z-modal)] flex flex-col overflow-hidden rounded-[var(--radius-dialog)] border border-[var(--border)] bg-[var(--popover)] shadow-[var(--shadow-popover)] focus:outline-none sm:inset-6"
        >
          <DialogTitle className="sr-only">{alt || 'Image preview'}</DialogTitle>
          <DialogDescription className="sr-only">
            {caption ?? 'Use zoom controls or +, -, and 0 keys to inspect this image.'}
          </DialogDescription>

          {/* Compact toolbar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-3.5 py-2.5 sm:px-4">
            <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--foreground-muted)]">
              <span className="truncate font-medium text-[var(--foreground)]">
                {alt || 'Preview'}
              </span>
              {naturalWidth && naturalHeight ? (
                <span className="hidden shrink-0 font-mono text-[0.6875rem] tabular-nums sm:inline">
                  {naturalWidth} × {naturalHeight}
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoom <= MIN_ZOOM}
                onClick={zoomOut}
                className="grid size-8 cursor-pointer place-items-center rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] disabled:pointer-events-none disabled:opacity-40"
              >
                <span aria-hidden="true" className="text-sm font-semibold leading-none">
                  −
                </span>
              </button>
              <span className="min-w-[3.25rem] text-center font-mono text-xs text-[var(--foreground-secondary)] tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoom >= MAX_ZOOM}
                onClick={zoomIn}
                className="grid size-8 cursor-pointer place-items-center rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] disabled:pointer-events-none disabled:opacity-40"
              >
                <Icon name="add" size={14} />
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={resetView}
                className="h-8 cursor-pointer rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
              >
                Fit
              </button>
              <DialogClose
                aria-label="Close image preview"
                className="ml-1 grid size-8 cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="close" size={15} />
              </DialogClose>
            </div>
          </div>

          {/* Interactive viewport */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden bg-[var(--background)] p-4 select-none"
            style={{ cursor: zoom > 1 ? (dragging ? 'grabbing' : 'grab') : 'default' }}
          >
            {failed ? (
              <p className="text-sm text-[var(--foreground-muted)]">
                Unable to load image preview.
              </p>
            ) : (
              <img
                src={src}
                alt={alt}
                draggable={false}
                onError={() => setFailed(true)}
                className="max-h-full max-w-full object-contain motion-safe:transition-transform motion-safe:duration-150"
                style={{
                  transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                }}
              />
            )}
          </div>

          {caption ? (
            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--sidebar)] px-4 py-2.5 text-center text-xs text-[var(--foreground-muted)]">
              {caption}
            </div>
          ) : null}
        </DialogRawContent>
      </DialogPortal>
    </Dialog>
  );
}
