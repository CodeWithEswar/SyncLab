import { Link, useSearchParams } from 'react-router';
import { Button, Icon, Popover, PopoverContent, PopoverTrigger, cn } from '@synclab/ui';
import { getHelpArticleById } from '../../features/help/help-registry';

export interface ContextualHelpButtonProps {
  /** Primary Help Center article ID for the current studio. */
  readonly articleId: string;
  /** Optional troubleshooting article ID relevant to the current studio. */
  readonly troubleshootingArticleId?: string;
  /** Optional link to a recorded Case Studies walkthrough. */
  readonly videoPath?: string;
  /** Accessible button label. */
  readonly label?: string;
  readonly className?: string;
}

/**
 * Compact progressive-disclosure contextual help trigger for studios.
 * Keeps headers clean without adding permanent explanatory banners.
 */
export function ContextualHelpButton({
  articleId,
  troubleshootingArticleId,
  videoPath,
  label = 'Open related help',
  className,
}: ContextualHelpButtonProps) {
  const [params] = useSearchParams();
  const guidePath = (article: string) => {
    const search = new URLSearchParams({ article });
    for (const key of ['ws', 'project']) {
      const value = params.get(key);
      if (value) search.set(key, value);
    }
    return '/help?' + search.toString();
  };
  const guide = getHelpArticleById(articleId);
  const troubleshooting = troubleshootingArticleId
    ? getHelpArticleById(troubleshootingArticleId)
    : undefined;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label={label}
          className={cn(
            'min-h-9 shrink-0 border border-[var(--border)] px-2.5 text-sm font-bold',
            className,
          )}
        >
          <Icon name="book" size={16} />
          <span className="hidden sm:inline">Help</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(20rem,calc(100vw-2rem))] space-y-2 p-2.5 text-sm"
      >
        <p className="px-1.5 text-sm font-bold text-[var(--foreground)]">Related help</p>
        <nav aria-label="Contextual help links" className="flex flex-col gap-0.5">
          {guide ? (
            <Link
              to={guidePath(guide.id)}
              className="flex items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2 py-2 font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              <span className="flex min-w-0 items-center gap-2 whitespace-normal">
                <Icon name="book" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
                <span className="whitespace-normal">{guide.title}</span>
              </span>
              <Icon
                name="arrowRight"
                size={13}
                className="shrink-0 text-[var(--foreground-muted)]"
              />
            </Link>
          ) : null}
          {troubleshooting ? (
            <Link
              to={guidePath(troubleshooting.id)}
              className="flex items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2 py-2 text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <span className="flex min-w-0 items-center gap-2 whitespace-normal">
                <Icon name="alert" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
                <span className="whitespace-normal">{troubleshooting.title}</span>
              </span>
              <Icon
                name="arrowRight"
                size={13}
                className="shrink-0 text-[var(--foreground-muted)]"
              />
            </Link>
          ) : null}
          {videoPath ? (
            <Link
              to={videoPath}
              className="flex items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2 py-2 text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <span className="flex min-w-0 items-center gap-2 whitespace-normal">
                <Icon name="play" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
                <span className="whitespace-normal">Watch video tutorial</span>
              </span>
              <Icon
                name="arrowRight"
                size={13}
                className="shrink-0 text-[var(--foreground-muted)]"
              />
            </Link>
          ) : null}
          <Link
            to="/help?section=shortcuts"
            className="flex items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2 py-2 text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          >
            <span className="flex min-w-0 items-center gap-2 whitespace-normal">
              <Icon name="command" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
              <span className="whitespace-normal">Keyboard shortcuts</span>
            </span>
            <Icon name="arrowRight" size={13} className="shrink-0 text-[var(--foreground-muted)]" />
          </Link>
        </nav>
      </PopoverContent>
    </Popover>
  );
}
