import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Icon } from '@synclab/ui';
import { resolveCaseStudyMediaUrl } from '../case-studies/case-studies-api';
import type { CaseStudyItem } from '../case-studies/types';

export interface HelpVideoCardProps {
  readonly video: CaseStudyItem;
  readonly showDescription?: boolean;
  readonly showMetaBadges?: boolean;
}

/**
 * Reusable Help Center video tutorial card reusing the real Case Studies media URL resolver.
 * Renders lazy-loaded 16:9 thumbnails with a clean fallback when media is unreachable.
 */
export function HelpVideoCard({
  video,
  showDescription = false,
  showMetaBadges = false,
}: HelpVideoCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <Link
      to={`/case-studies/${encodeURIComponent(video.slug)}`}
      className="group flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] transition-colors hover:border-[var(--interactive-outline)] hover:bg-[var(--surface-hover)]/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <div className="relative aspect-video w-full overflow-hidden border-b border-[var(--border)] bg-[var(--surface-elevated)]">
        {!imgFailed && video.thumbnailPath ? (
          <img
            src={resolveCaseStudyMediaUrl(video.thumbnailPath)}
            alt={`${video.title} thumbnail`}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--foreground-muted)]">
            <Icon name="play" size={24} />
          </div>
        )}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          <span className="grid size-9 place-items-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-sm">
            <Icon name="play" size={14} />
          </span>
        </span>
        <span className="absolute right-2 bottom-2 rounded-[var(--radius-inline-code)] bg-black/80 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-white tabular-nums backdrop-blur-sm">
          {video.durationLabel}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5 p-3.5 sm:p-4">
        <div className="space-y-1.5">
          <Badge tone="outline" size="compact" className="max-w-full truncate">
            {video.category}
          </Badge>
          <p className="text-base leading-snug font-bold text-[var(--foreground)]">{video.title}</p>
          {showDescription ? (
            <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
              {video.description}
            </p>
          ) : null}
        </div>

        {showMetaBadges ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {video.chapters.length > 0 ? (
              <Badge tone="neutral" size="compact">
                {video.chapters.length} chapters
              </Badge>
            ) : null}
            {video.cues.length > 0 ? (
              <Badge tone="neutral" size="compact">
                Transcript
              </Badge>
            ) : null}
            {video.captionsPath ? (
              <Badge tone="neutral" size="compact">
                Captions
              </Badge>
            ) : null}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]">
            <Icon name="play" size={12} />
            Watch walkthrough
          </span>
        )}
      </div>
    </Link>
  );
}
