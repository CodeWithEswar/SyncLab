import { useRef, useState } from 'react';
import { Icon, cn } from '@synclab/ui';
import { DocsImagePreview } from './DocsImagePreview';
import { isSafeImageSrc } from './docs-utils';

export interface DocsImageProps {
  readonly src?: string | undefined;
  readonly alt?: string | undefined;
  readonly caption?: string | undefined;
  readonly width?: number | string | undefined;
  readonly height?: number | string | undefined;
  readonly zoomable?: boolean | undefined;
  readonly className?: string | undefined;
}

/**
 * Responsive documentation image component with safe URL checks,
 * intrinsic aspect preservation, error fallback, optional caption, and lightbox zoom.
 */
export function DocsImage({
  src,
  alt = '',
  caption,
  width,
  height,
  zoomable = false,
  className,
}: DocsImageProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dims, setDims] = useState<{ w?: number; h?: number }>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const valid = isSafeImageSrc(src);

  const imageNode =
    !valid || failed || !src ? (
      <div
        role="img"
        aria-label={alt || 'Unavailable documentation image'}
        className="flex min-h-[8rem] items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] px-4 py-6 text-xs text-[var(--foreground-muted)]"
      >
        Image unavailable
      </div>
    ) : zoomable ? (
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setPreviewOpen(true)}
        aria-label={alt ? `Preview image: ${alt}` : 'Preview image'}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          onError={() => setFailed(true)}
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setDims({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          className={cn('mx-auto block h-auto max-w-full object-contain', className)}
        />
        <span
          aria-hidden="true"
          className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--popover)]/92 px-2.5 py-1 text-[0.6875rem] font-medium text-[var(--foreground)] opacity-90 shadow-[var(--shadow-subtle)] transition-opacity group-hover:opacity-100"
        >
          <Icon name="expand" size={12} />
          Preview
        </span>
      </button>
    ) : (
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn(
          'mx-auto block h-auto max-w-full rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] object-contain',
          className,
        )}
      />
    );

  return (
    <>
      {caption ? (
        <figure className="my-5 space-y-2">
          {imageNode}
          <figcaption className="text-center text-xs leading-relaxed text-[var(--foreground-muted)]">
            {caption}
          </figcaption>
        </figure>
      ) : (
        <div className="my-5">{imageNode}</div>
      )}

      {zoomable && valid && !failed && src ? (
        <DocsImagePreview
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          src={src}
          alt={alt}
          caption={caption}
          naturalWidth={dims.w}
          naturalHeight={dims.h}
          returnFocusRef={triggerRef}
        />
      ) : null}
    </>
  );
}
